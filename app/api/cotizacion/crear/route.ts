import { NextResponse } from "next/server";
import { createAdminSupabase, createServerSupabase } from "../../../lib/supabase";
import { cotizarEnvioReal, filtrarPaqueterias,
  precioEnvioAlCliente,
} from "../../../lib/skydropx";
import { type Paquete } from "../../../lib/lotes";
import { limpiarItems, resolverItems, type ItemCot } from "../../../lib/cotItems";
import { fuenteValida } from "../../../lib/origen";
import { limpiarEntregaMano } from "../../../lib/entregaMano";
import { esBotAutorizado, usuarioBot } from "../../../lib/botAuth";

// Crea una COTIZACIÓN desde la app de inventario (otro dominio → CORS abierto,
// pero protegido por el token de sesión Supabase: solo personal logueado).
// Cotiza el envío real con Skydropx y devuelve el link listo para WhatsApp.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-bot-secret",
};
function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: CORS });
}
export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

async function verificarUsuario(token: string | undefined) {
  if (!token) return null;
  try {
    const sb = createServerSupabase();
    const { data, error } = await sb.auth.getUser(token);
    if (error || !data?.user) return null;
    return data.user;
  } catch {
    return null;
  }
}

// Lo que la clienta tendrá que completar en el link antes de pagar.
function faltanDelCliente(envio: Record<string, string>, enMano = false): string[] {
  const falta: string[] = [];
  if (!enMano && (!envio.calle || !envio.numero)) falta.push("calle y número");
  if (!enMano && !envio.colonia) falta.push("colonia");
  if (!envio.nombre) falta.push("nombre");
  if ((envio.telefono || "").length !== 10) falta.push("teléfono");
  if (!enMano && !envio.email) falta.push("correo");
  return falta;
}

// Código corto, fácil de dictar por teléfono (sin 0/O ni 1/I).
function codigoCorto(): string {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 6; i++) s += abc[Math.floor(Math.random() * abc.length)];
  return s;
}

export async function POST(req: Request) {
  let body: {
    token?: string;
    loteId?: string;
    qty?: number;
    clienteNombre?: string;
    envio?: Record<string, string>;
    cotizarEnvio?: boolean;
    servicioCode?: string;
    paquete?: { length?: number; width?: number; height?: number; weight?: number };
    cajas?: number;
    /** Si viene, se ACTUALIZA esa cotización en vez de crear otra: el link que
     *  ya se mandó por WhatsApp sigue sirviendo y muestra lo nuevo. */
    id?: string;
    /** Descuento en PESOS para esta compra (o porcentaje, lo que venga). */
    descuento?: number;
    descuentoPct?: number;
    descuentoMotivo?: string;
    /** Lote(s) y/o productos sueltos: [{tipo,ref,qty}]. Si no viene, se usa
     *  loteId/qty como antes. */
    items?: unknown;
    /** Bot vendedor: secreto compartido y quién cotiza (bot:tg:123). */
    botSecret?: string;
    creadaPor?: string;
    /** Contra entrega en CDMX/Edomex (bot, auditoría 3-dic-2026): sin paquetería ni costo de envío; se paga el
     *  10 % de anticipo por transferencia y el resto al entregar en el punto elegido. */
    contraEntrega?: { punto?: string };
    /** Entrega en mano (panel, 21-dic-2026): cualquier lugar, sin paquetería ni costo, se paga completo antes. */
    entregaMano?: { lugar?: string; nota?: string };
    /** De dónde llegó la clienta, si el bot lo sabe por su conversación (lib/origen.ts). */
    origen?: string;
  };
  try {
    body = await req.json();
  } catch {
    return json({ error: "JSON inválido" }, 400);
  }

  // Sesión del panel, o el bot vendedor con su secreto (misma lógica, otro firmante).
  const user = esBotAutorizado(req, body) ? usuarioBot(body.creadaPor) : await verificarUsuario(body.token);
  if (!user) return json({ error: "No autorizado. Inicia sesión de nuevo." }, 401);

  // Lo que lleva la cotización. Formato nuevo (items) o el viejo (loteId+qty).
  const qty = Math.min(20, Math.max(1, Math.floor(Number(body.qty) || 1)));
  let listaItems: ItemCot[] = limpiarItems(body.items);
  if (!listaItems.length) {
    if (!body.loteId) return json({ error: "La cotización va vacía." }, 400);
    listaItems = [{ tipo: "lote", ref: String(body.loteId), qty }];
  }
  const resuelto = await resolverItems(listaItems);
  if (resuelto.error) return json({ error: resuelto.error }, 400);
  const loteItem = resuelto.items.find((i) => i.tipo === "lote");

  const e = body.envio || {};
  const envio = {
    nombre: (e.nombre || "").trim(),
    telefono: (e.telefono || "").replace(/\D/g, ""),
    email: (e.email || "").trim(),
    calle: (e.calle || "").trim(),
    numero: (e.numero || "").trim(),
    colonia: (e.colonia || "").trim(),
    cp: (e.cp || "").replace(/\D/g, ""),
    ciudad: (e.ciudad || "").trim(),
    estado: (e.estado || "").trim(),
    referencias: (e.referencias || "").trim(),
  };

  // Para COTIZAR el envío basta el C.P.: la paquetería cobra por zona, no por
  // calle. Lo demás (calle, número, correo) lo puede llenar la clienta en el
  // link antes de pagar, así no tiene que dar su domicilio por WhatsApp.
  const enMano = body.entregaMano && !body.contraEntrega ? limpiarEntregaMano(body.entregaMano) : null;
  if (body.entregaMano && !enMano) return json({ error: "Escribe en qué lugar se le entrega." }, 400);

  const faltan: string[] = [];
  if (!enMano && envio.cp.length !== 5) faltan.push("C.P. (5 dígitos)");
  if (!enMano && (!envio.estado || !envio.ciudad)) {
    faltan.push("estado y ciudad (se llenan solos al escribir el C.P.)");
  }
  if (envio.telefono && envio.telefono.length !== 10) {
    faltan.push("WhatsApp de 10 dígitos (o déjalo vacío)");
  }
  if (envio.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(envio.email)) {
    faltan.push("correo bien escrito (o déjalo vacío)");
  }
  if (faltan.length) {
    return json({ error: "Faltan datos: " + faltan.join(", ") }, 400);
  }

  // Valor de la mercancía: entra en el cálculo del envío porque la
  // protección obligatoria se cobra sobre él.
  const subtotal = resuelto.subtotal;

  // Descuento SOLO para esta cotización. Se acepta en pesos o en porcentaje;
  // se guarda siempre el monto en pesos ya calculado. Nunca puede dejar el
  // lote en cero ni en negativo.
  const pct = Math.min(60, Math.max(0, Number(body.descuentoPct) || 0));
  const descuentoBruto = pct > 0 ? (subtotal * pct) / 100 : Number(body.descuento) || 0;
  const descuento = Math.min(
    Math.max(0, Math.round(descuentoBruto)),
    subtotal - 1
  );

  // ---- Cotizar el envío REAL con Skydropx ----
  let costo = 0;
  let paqueteria = "";
  let servicio = "";
  let servicioCode = "";
  let dias: number | null = null;

  // Caja: si la dueña eligió/midió una, esa manda. Si no, la típica del lote.
  const lim = (v: unknown, min: number, max: number) =>
    Math.min(max, Math.max(min, Number(v) || 0));
  let paqueteUsado: Paquete | null = null;
  let parcels: Paquete[];
  if (body.paquete && Number(body.paquete.weight) > 0) {
    paqueteUsado = {
      length: lim(body.paquete.length, 1, 150),
      width: lim(body.paquete.width, 1, 150),
      height: lim(body.paquete.height, 1, 150),
      weight: lim(body.paquete.weight, 0.1, 70),
    };
    const nCajas = Math.min(20, Math.max(1, Math.floor(Number(body.cajas) || qty)));
    parcels = Array.from({ length: nCajas }, () => paqueteUsado as Paquete);
  } else {
    parcels = resuelto.parcels;
  }

  // Contra entrega: solo CDMX (01000-16999) y Edomex (50000-57999) y en los dos puntos de entrega.
  const PUNTOS_CE = ["Bosques de Aragón", "colonia Sinatel"];
  const puntoCE = body.contraEntrega ? PUNTOS_CE.find((p) => p === body.contraEntrega?.punto) : undefined;
  if (body.contraEntrega) {
    const n = Number(envio.cp);
    const zonaOk = (n >= 1000 && n <= 16999) || (n >= 50000 && n <= 57999);
    if (!puntoCE) return json({ error: "Contra entrega: el punto debe ser " + PUNTOS_CE.join(" o ") + "." }, 400);
    if (!zonaOk) return json({ error: "Contra entrega solo aplica en CDMX y Estado de México." }, 400);
    if (!resuelto.items.some((i) => i.tipo !== "producto")) return json({ error: "Contra entrega es solo para lotes." }, 400);
  }

  try {
    if (puntoCE || enMano) throw new Error("sin_paqueteria");
    if (!parcels.length) throw new Error("sin_caja");
    const todas = await cotizarEnvioReal(
      { cp: envio.cp, estado: envio.estado, ciudad: envio.ciudad, colonia: envio.colonia },
      parcels
    );
    const rates = filtrarPaqueterias(todas);
    if (rates.length) {
      const elegida =
        rates.find((r) => r.servicioCode === body.servicioCode) || rates[0];
      costo = precioEnvioAlCliente(elegida.total, subtotal - descuento);
      paqueteria = elegida.proveedor;
      servicio = elegida.servicio;
      servicioCode = elegida.servicioCode;
      dias = elegida.dias;
    }
  } catch {
    // Si Skydropx falla, la cotización se crea sin envío y se avisa.
  }

  if (puntoCE) {
    costo = 0;
    paqueteria = `Contra entrega (${puntoCE})`;
    servicio = "contra-entrega";
    servicioCode = "contra-entrega";
    dias = null;
  }
  if (enMano) {
    costo = 0;
    paqueteria = `Entrega en mano (${enMano.lugar})`;
    servicio = "entrega-mano";
    servicioCode = "entrega-mano";
    dias = null;
  }
  const total = subtotal - descuento + costo;

  const sb = createAdminSupabase();

  const origen = fuenteValida(body.origen);
  const campos = {
    // lote_id/qty se conservan por compatibilidad con lo ya guardado.
    lote_id: loteItem ? loteItem.ref : null,
    qty: loteItem ? loteItem.qty : 1,
    items: listaItems,
    cliente_nombre: (body.clienteNombre || envio.nombre).trim().slice(0, 60),
    // Guardamos la caja usada: al generar la guía se reutiliza la misma medida
    // con la que se cotizó, para que el costo no cambie.
    envio: { ...envio, ...(paqueteUsado ? { paquete: paqueteUsado } : {}), ...(puntoCE ? { contra_entrega: puntoCE } : {}), ...(enMano ? { entrega_mano: enMano } : {}), ...(origen ? { origen_visita: origen } : {}) },
    envio_costo: costo,
    envio_paqueteria: paqueteria,
    envio_servicio: servicio,
    envio_servicio_code: servicioCode,
    envio_dias: dias,
    subtotal,
    descuento,
    descuento_pct: pct > 0 ? pct : null,
    descuento_motivo: (body.descuentoMotivo || "").trim().slice(0, 120) || null,
    total,
  };

  // ---- EDITAR una cotización que ya existe (mismo link) ----
  const idEditar = (body.id || "").trim().toUpperCase();
  if (idEditar) {
    const { data: previa } = await sb
      .from("cotizaciones")
      .select("id,pagada,envio")
      .eq("id", idEditar)
      .maybeSingle();
    if (!previa) return json({ error: "Esa cotización ya no existe." }, 404);
    if (previa.pagada) {
      return json(
        { error: "Esa cotización ya fue pagada: haz una nueva." },
        409
      );
    }
    // El origen con el que nació la cotización no se pierde al editarla.
    const origenPrevio = fuenteValida((previa.envio as Record<string, unknown> | null)?.origen_visita);
    if (origenPrevio) campos.envio = { ...campos.envio, origen_visita: origenPrevio };
    const { error: errUp } = await sb
      .from("cotizaciones")
      .update({ ...campos, editada_en: Date.now(), creada_por: user.email || "" })
      .eq("id", idEditar);
    if (errUp) {
      return json({ error: "No se pudo actualizar: " + errUp.message }, 500);
    }
    return json({
      ok: true,
      id: idEditar,
      editada: true,
      falta_cliente: faltanDelCliente(envio, Boolean(enMano)),
      lote: resuelto.items.map((i) => (i.qty > 1 ? i.qty + '× ' : '') + i.nombre).join(' + '),
      piezas: resuelto.piezasLote,
      subtotal,
      descuento,
      envio_costo: costo,
      envio_paqueteria: paqueteria,
      envio_dias: dias,
      total,
      sin_envio: costo === 0 && !puntoCE && !enMano,
      contra_entrega: puntoCE ?? null,
      entrega_mano: enMano,
    });
  }

  // ---- CREAR una nueva: código único (reintenta si choca) ----
  let id = codigoCorto();
  for (let i = 0; i < 5; i++) {
    const { data } = await sb.from("cotizaciones").select("id").eq("id", id).maybeSingle();
    if (!data) break;
    id = codigoCorto();
  }

  const { error } = await sb.from("cotizaciones").insert({
    id,
    ...campos,
    creada_en: Date.now(),
    creada_por: user.email || "",
  });
  if (error) {
    return json({ error: "No se pudo guardar la cotización: " + error.message }, 500);
  }

  return json({
    ok: true,
    id,
    falta_cliente: faltanDelCliente(envio, Boolean(enMano)),
    lote: resuelto.items.map((i) => (i.qty > 1 ? i.qty + '× ' : '') + i.nombre).join(' + '),
    piezas: resuelto.piezasLote,
    subtotal,
    descuento,
    envio_costo: costo,
    envio_paqueteria: paqueteria,
    envio_dias: dias,
    total,
    sin_envio: costo === 0 && !puntoCE && !enMano,
    contra_entrega: puntoCE ?? null,
      entrega_mano: enMano,
  });
}
