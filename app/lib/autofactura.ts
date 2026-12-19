// Autofactura de The Makeup (18-dic-2026): la clienta que marcó «Quiero factura» y pagó recibe una liga
// firmada (/factura/<cotización>?t=…) y genera su CFDI sola. Quién puede y por qué se decide AQUÍ;
// la página, la API y el bot preguntan a esta misma función.
//
// Candados: solo con factura pedida y cobrada (el IVA se cobró), pago desde el 1-ene-2027, dentro del mes
// del pago, una sola vez, solo personas físicas (a una empresa María le tendría que retener ISR: esa la ve
// el equipo), y el total del CFDI tiene que cuadrar con lo cobrado.
import { Resend } from "resend";
import { createAdminSupabase } from "./supabase";
import { FACTURA_DESDE, FACTURA_DESDE_TEXTO, facturaPedida } from "./factura";
import { stripeApi } from "./stripe";
import { EMAIL_AVISOS, EMAIL_NEGOCIO, emailConfigurado } from "./email";
import {
  construirCfdi, crearCfdi, esRfcPersonaFisica, esRfcPersonaMoral, facturamaConfigurado, mensajeReceptor,
  pdfBase64, totalCfdi, xmlBase64, type ConceptoFactura, type ReceptorFiscal,
} from "./facturama";

const ZONA = "America/Mexico_City";
const r2 = (n: number) => Math.round(n * 100) / 100;

type FacturaOrden = {
  pedida?: boolean; iva?: number; recargo_tarjeta?: number; forma?: string;
  uuid?: string | null; facturama_id?: string; rfc?: string; nombre?: string; email?: string; timbrada_en?: number;
  estado?: string; desde?: number; ultimo_error?: string;
};
type ItemOrden = { tipo: string; ref: string; nombre: string; precio: number; qty: number; piezas?: number; descuento?: number };
type Orden = { id: string; items: ItemOrden[]; total: number; status: string; envio: Record<string, unknown> & { factura?: FacturaOrden | false; costo_cobrado?: number }; email: string | null; cliente: string | null; mp_payment_id: string | null; fecha_pago: number | null };

export type EstadoAutofactura = "puede" | "facturada" | "sin-factura" | "sin-pagar" | "antes" | "cerrada";
export type Autofactura = {
  cotizacionId: string;
  estado: EstadoAutofactura;
  texto: string;
  orden: Orden | null;
  cobrado: number;
  conceptos: ConceptoFactura[];
  email: string;
  limite: string;
};

function fechaCdmx(ms: number) {
  const [a, m, d] = new Date(ms).toLocaleDateString("en-CA", { timeZone: ZONA }).split("-").map(Number);
  return { a, m, d };
}
/** Se factura dentro del mes en que se pagó (hora de la CDMX). */
function ventana(pagoMs: number, ahora = Date.now()) {
  const p = fechaCdmx(pagoMs), h = fechaCdmx(ahora);
  const ultimo = new Date(Date.UTC(p.a, p.m, 0)).getUTCDate();
  const limite = new Date(Date.UTC(p.a, p.m - 1, ultimo)).toLocaleDateString("es-MX", { day: "numeric", month: "long", timeZone: "UTC" });
  return { abierta: p.a === h.a && p.m === h.m, limite };
}

const pagada = (o: Orden) => Boolean(o.fecha_pago) && !/pending|cancel|error|revisi|reembols/i.test(o.status || "");

/** Renglones del CFDI con lo que de verdad se cobró (precios del sitio sin IVA). */
export function conceptosDeOrden(o: Orden): ConceptoFactura[] {
  const c: ConceptoFactura[] = (o.items || []).map((i) => {
    const qty = Math.max(1, Number(i.qty) || 1);
    const importe = Number(i.precio) * qty - (Number(i.descuento) || 0);
    const esLote = i.tipo === "lote";
    return {
      descripcion: esLote ? `${i.nombre}${i.piezas ? ` (${i.piezas} piezas de maquillaje)` : ""}` : i.nombre,
      cantidad: esLote ? 1 : qty,
      precioSinIva: esLote ? importe : importe / qty,
    };
  });
  const envio = Number(o.envio?.costo_cobrado) || 0;
  if (envio > 0) c.push({ descripcion: "Servicio de envío", cantidad: 1, precioSinIva: envio, tipo: "envio" });
  const f = (o.envio?.factura || {}) as FacturaOrden;
  const recargo = Number(f.recargo_tarjeta) || 0;
  // La comisión ya trae su IVA adentro (así se cobró): se desglosa para que el CFDI cuadre con el cobro.
  if (recargo > 0) {
    // Base cuyo base + IVA (cada uno a centavos) dé EXACTO lo cobrado; si no existe, la más cercana.
    const cands = [-0.02, -0.01, 0, 0.01, 0.02].map((d) => r2(recargo / 1.16 + d));
    const base = cands.find((b) => r2(b + r2(b * 0.16)) === r2(recargo)) ?? r2(recargo / 1.16);
    c.push({ descripcion: "Cargo por pago con tarjeta", cantidad: 1, precioSinIva: base, tipo: "comision" });
  }
  return c;
}

export async function autofacturaDe(cotizacionId: string, ahora = Date.now()): Promise<Autofactura | null> {
  const id = cotizacionId.trim().toUpperCase();
  const sb = createAdminSupabase();
  const { data: cot } = await sb.from("cotizaciones").select("id,envio,pagada,orden_id").eq("id", id).maybeSingle();
  if (!cot) return null;
  const base = { cotizacionId: id, orden: null, cobrado: 0, conceptos: [], email: String((cot.envio as Record<string, unknown> | null)?.email || ""), limite: "" };
  if (!facturaPedida(cot)) {
    return { ...base, estado: "sin-factura", texto: "Esta compra se hizo sin factura: la factura se pide marcando «Quiero factura» antes de pagar. Escríbenos por WhatsApp si la necesitas." };
  }
  // La orden pagada de la cotización (la del último cobro).
  const { data: ords } = await sb.from("ordenes_web")
    .select("id,items,total,status,envio,email,cliente,mp_payment_id,fecha_pago")
    .eq("envio->>cotizacion", id).not("fecha_pago", "is", null).order("fecha_pago", { ascending: false }).limit(5);
  const orden = ((ords || []) as Orden[]).find(pagada) ?? null;
  if (!orden) return { ...base, estado: "sin-pagar", texto: "Todavía no vemos tu pago. En cuanto se confirme, con esta misma liga generas tu factura." };
  const f = (orden.envio?.factura || null) as FacturaOrden | null;
  const conceptos = conceptosDeOrden(orden);
  const cobrado = r2(Number(orden.total) + (Number(orden.envio?.costo_cobrado) || 0) + (Number(f?.iva) || 0) + (Number(f?.recargo_tarjeta) || 0));
  const email = String(orden.email || orden.envio?.email || base.email || "");
  const v = ventana(Number(orden.fecha_pago), ahora);
  const comun = { ...base, orden, cobrado, conceptos, email, limite: v.limite };
  if (f?.uuid) return { ...comun, estado: "facturada", texto: "Esta compra ya tiene factura. Te la enviamos por correo (PDF y XML)." };
  if (!f?.pedida) return { ...comun, estado: "sin-factura", texto: "Este pago se registró sin el IVA de la factura. Escríbenos por WhatsApp y lo revisamos." };
  if (Number(orden.fecha_pago) < FACTURA_DESDE) return { ...comun, estado: "antes", texto: `Facturamos las compras pagadas a partir del ${FACTURA_DESDE_TEXTO}.` };
  if (!v.abierta) return { ...comun, estado: "cerrada", texto: `El plazo para facturar esta compra terminó el ${v.limite}. Escríbenos por WhatsApp.` };
  return { ...comun, estado: "puede", texto: `Puedes generarla hasta el ${v.limite}.` };
}

/** Forma de pago SAT según cómo pagó: tarjeta de débito 28, de crédito 04; transferencia/OXXO 03. */
async function formaDePago(o: Orden): Promise<string> {
  const pid = String(o.mp_payment_id || "");
  if (!pid.startsWith("pi_")) return "03";
  try {
    const pi = await stripeApi<{ latest_charge?: { payment_method_details?: { card?: { funding?: string } } } }>("GET", `/payment_intents/${pid}`, { expand: ["latest_charge"] });
    return pi.latest_charge?.payment_method_details?.card?.funding === "debit" ? "28" : "04";
  } catch {
    return "04";
  }
}

async function guardarFactura(ordenId: string, cambios: Partial<FacturaOrden>) {
  const sb = createAdminSupabase();
  const { data } = await sb.from("ordenes_web").select("envio").eq("id", ordenId).maybeSingle();
  const envio = (data?.envio || {}) as Record<string, unknown>;
  const f = (envio.factura || {}) as FacturaOrden;
  await sb.from("ordenes_web").update({ envio: { ...envio, factura: { ...f, ...cambios } } }).eq("id", ordenId);
}

export type ResultadoFactura = { ok: boolean; uuid?: string | null; error?: string; status?: number };

/** Timbra (CFDI REAL), lo guarda en la orden y manda PDF y XML por correo. */
export async function facturar(cotizacionId: string, receptor: ReceptorFiscal, email: string): Promise<ResultadoFactura> {
  if (!facturamaConfigurado()) return { ok: false, status: 503, error: "La facturación en línea aún no está activa. Escríbenos por WhatsApp y te la generamos." };
  const a = await autofacturaDe(cotizacionId);
  if (!a || !a.orden) return { ok: false, status: 404, error: a?.texto || "No encontramos esa compra." };
  if (a.estado !== "puede") return { ok: false, status: 409, error: a.texto };
  const rfc = receptor.rfc.trim().toUpperCase();
  if (esRfcPersonaMoral(rfc)) {
    return { ok: false, status: 409, error: "Para facturar a una empresa escríbenos por WhatsApp con tu constancia: esa factura la generamos nosotros." };
  }
  if (!esRfcPersonaFisica(rfc)) return { ok: false, status: 400, error: "El RFC no tiene un formato válido (13 caracteres, como en tu constancia)." };
  if (rfc === "XAXX010101000") return { ok: false, status: 400, error: "Escribe tu RFC (el de público en general no sirve para tu factura)." };

  // El CFDI debe sumar lo cobrado: si no cuadra, no se timbra (lo revisa el equipo).
  const total = totalCfdi(a.conceptos);
  if (Math.abs(total - a.cobrado) > 0.1) {
    console.error("[autofactura] no cuadra", a.cotizacionId, { total, cobrado: a.cobrado });
    return { ok: false, status: 409, error: "Tu factura necesita una revisión. Escríbenos por WhatsApp y te la generamos hoy mismo." };
  }

  // Candado contra doble clic / dos pestañas: si otra solicitud está timbrando, esta espera.
  const f = (a.orden.envio.factura || {}) as FacturaOrden;
  if (f.estado === "timbrando" && Date.now() - (f.desde || 0) < 120_000) {
    return { ok: false, status: 409, error: "Tu factura se está generando. Revisa tu correo en un minuto." };
  }
  await guardarFactura(a.orden.id, { estado: "timbrando", desde: Date.now() });

  let cfdi: Awaited<ReturnType<typeof crearCfdi>>;
  try {
    cfdi = await crearCfdi(construirCfdi(a.conceptos, { ...receptor, rfc }, await formaDePago(a.orden)));
  } catch (e) {
    const detalle = String((e as Error)?.message ?? e);
    console.error("[autofactura]", a.cotizacionId, detalle);
    await guardarFactura(a.orden.id, { estado: "error", ultimo_error: detalle.slice(0, 400) });
    const esConfig = /\b401\b|\b403\b|\b500\b|ExpeditionPlace|Issuer|Csd|certificad|Unauthorized|folios/i.test(detalle);
    return {
      ok: false, status: 422,
      error: esConfig
        ? "No pudimos conectar con el sistema de facturas en este momento. Intenta más tarde o escríbenos por WhatsApp."
        : mensajeReceptor(detalle) || "El SAT rechazó los datos. Revisa que RFC, nombre, régimen y código postal sean EXACTAMENTE los de tu constancia.",
    };
  }
  // Desde aquí el CFDI YA existe ante el SAT: nada de lo que falle abajo se reporta como error (se volvería a timbrar).
  await guardarFactura(a.orden.id, {
    estado: "timbrada", uuid: cfdi.Uuid, facturama_id: cfdi.Id, rfc, nombre: receptor.nombre.trim().toUpperCase(), email, timbrada_en: Date.now(),
  }).catch((e) => console.error("[autofactura] TIMBRADA SIN GUARDAR", a.cotizacionId, cfdi.Uuid, e));
  try {
    if (emailConfigurado()) {
      const [pdf, xml] = await Promise.all([pdfBase64(cfdi.Id), xmlBase64(cfdi.Id)]);
      const resend = new Resend(process.env.RESEND_API_KEY);
      await resend.emails.send({
        from: `The Makeup Mayoreo <${EMAIL_NEGOCIO}>`,
        to: email,
        bcc: EMAIL_AVISOS,
        subject: `Tu factura de la compra ${a.cotizacionId} · The Makeup`,
        html:
          `<div style="font-family:Arial,sans-serif;color:#3a2a2f"><h2>Aquí está tu factura 🧾</h2>` +
          `<p>Te mandamos el <b>PDF</b> y el <b>XML</b> de tu compra <b>${a.cotizacionId}</b>.</p>` +
          `<p>Folio fiscal (UUID): <b>${cfdi.Uuid ?? "—"}</b></p>` +
          `<p style="color:#7a6168;font-size:13px">¡Gracias por tu compra!</p></div>`,
        attachments: [
          { filename: `Factura-${a.cotizacionId}.pdf`, content: pdf },
          { filename: `Factura-${a.cotizacionId}.xml`, content: xml },
        ],
      });
    }
  } catch (e) {
    console.error("[autofactura] timbrada, pero no salió el correo:", a.cotizacionId, cfdi.Uuid, (e as Error).message);
  }
  return { ok: true, uuid: cfdi.Uuid };
}
