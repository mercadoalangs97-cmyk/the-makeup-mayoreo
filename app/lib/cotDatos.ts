import { createAdminSupabase } from "./supabase";
import { LOTES } from "./lotes";
import { itemsDeCotizacion, loteFisicoOcupado, resolverItems } from "./cotItems";
import { cargosFactura, facturaDisponible, facturaPedida, ligaFactura } from "./factura";
import { SITE_URL } from "./site";
import type { CotData } from "../cotizacion/[id]/CotizacionPago";

/**
 * Lo que enseña la página de la cotización, recalculado en el servidor. Lo usan la página (al abrir) y
 * /api/cotizacion/datos (para que se actualice sola). null = no existe o ya no se puede armar.
 */
export async function datosCotizacion(id: string): Promise<CotData | null> {
  const codigo = id.trim().toUpperCase();

  const sb = createAdminSupabase();
  const { data: cot } = await sb
    .from("cotizaciones")
    .select("*")
    .eq("id", codigo)
    .maybeSingle();
  if (!cot) return null;

  const resuelto = await resolverItems(itemsDeCotizacion(cot));
  if (resuelto.error || !resuelto.items.length) return null;
  const loteItem = resuelto.items.find((i) => i.tipo === "lote");
  const lote = loteItem ? LOTES.find((l) => l.id === loteItem.ref) : undefined;
  const principal = resuelto.items[0];

  const env = (cot.envio || {}) as Record<string, string>;
  const qty = loteItem ? loteItem.qty : 1;
  const subtotal = resuelto.subtotal;
  const descuento = Math.max(0, Math.round(Number(cot.descuento) || 0));
  const envioCosto = Math.max(0, Math.round(Number(cot.envio_costo) || 0));
  // Factura (18-dic-2026): más IVA, y con tarjeta la comisión del banco sobre ese IVA.
  const disponible = facturaDisponible();
  const conFactura = facturaPedida(cot) && disponible;
  const cargos = cargosFactura(subtotal - descuento + envioCosto);
  const iva = conFactura ? cargos.iva : 0;
  // Pagada: ¿ya tiene factura timbrada? (se guarda en la orden)
  let facturaUuid: string | null = null;
  if (cot.pagada && conFactura && cot.orden_id) {
    const { data: o } = await sb.from("ordenes_web").select("envio").eq("id", cot.orden_id).maybeSingle();
    facturaUuid = ((o?.envio as { factura?: { uuid?: string } } | null)?.factura?.uuid) ?? null;
  }

  return {
    id: codigo,
    nombre: (cot.cliente_nombre || env.nombre || "").split(" ")[0] || "",
    loteId: lote ? lote.id : "",
    loteNombre: principal.nombre,
    loteFoto: lote ? lote.foto : null,
    piezas: resuelto.piezasLote,
    qty,
    ppu: lote
      ? lote.precio / lote.piezas
      : principal.tipo === "personalizado" && (principal.piezas || 0) > 0
      ? principal.precio / principal.piezas
      : 0,
    // Renglones de la cotización (lote y/o productos sueltos).
    lineas: resuelto.items.map((i) => ({
      nombre: i.nombre,
      qty: i.qty,
      importe: i.importe,
      esLote: i.tipo !== "producto",
      descripcion: i.descripcion ?? null,
    })),
    subtotal,
    descuento,
    descuentoPct: cot.descuento_pct ?? null,
    envioCosto,
    envioPaqueteria: cot.envio_paqueteria || "",
    envioDias: cot.envio_dias ?? null,
    total: Math.round((subtotal - descuento + envioCosto + iva) * 100) / 100,
    factura: {
      disponible,
      pedida: conFactura,
      iva,
      ivaSiPide: cargos.iva,
      recargoTarjeta: conFactura ? cargos.recargoTarjeta : 0,
      recargoSiPide: cargos.recargoTarjeta,
      liga: cot.pagada && conFactura ? ligaFactura(SITE_URL, codigo) : null,
      uuid: facturaUuid,
      bloqueada: Boolean(cot.transferencia_aviso_en),
    },
    ciudad: env.ciudad || "",
    estado: env.estado || "",
    cp: env.cp || "",
    pagada: !!cot.pagada,
    loteNoDisponible: await loteFisicoOcupado(cot),
    // Anticipo ya recibido: la pagina muestra el saldo y cambia los botones.
    apartado: Math.max(0, Math.round(Number(cot.apartado_monto) || 0)),
    // Cuando se aparto, para calcular los 5 dias de reserva.
    apartadoEn: Number(cot.apartado_en) || 0,
    // Lo que NO le pedimos por WhatsApp: lo llena aquí antes de pagar.
    yaTiene: {
      nombre: (env.nombre || "").trim(),
      telefono: (env.telefono || "").trim(),
      email: (env.email || "").trim(),
      calle: (env.calle || "").trim(),
      numero: (env.numero || "").trim(),
      colonia: (env.colonia || "").trim(),
      referencias: (env.referencias || "").trim(),
    },
  };
}
