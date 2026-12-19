import type { Metadata } from "next";
import { notFound } from "next/navigation";
import SiteHeader from "../../components/SiteHeader";
import SiteFooter from "../../components/SiteFooter";
import { createAdminSupabase } from "../../lib/supabase";
import { LOTES } from "../../lib/lotes";
import { itemsDeCotizacion, loteFisicoOcupado, resolverItems } from "../../lib/cotItems";
import CotizacionPago, { type CotData } from "./CotizacionPago";
import { cargosFactura, facturaDisponible, facturaPedida, ligaFactura } from "../../lib/factura";
import { SITE_URL } from "../../lib/site";

// Cotización personal enviada por WhatsApp: NO debe indexarse.
export const metadata: Metadata = {
  title: "Tu cotización · AMARÉA",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export default async function CotizacionPorId({ params }: Params) {
  const { id } = await params;
  const codigo = decodeURIComponent(id).trim().toUpperCase();

  const sb = createAdminSupabase();
  const { data: cot } = await sb
    .from("cotizaciones")
    .select("*")
    .eq("id", codigo)
    .maybeSingle();
  if (!cot) notFound();

  const resuelto = await resolverItems(itemsDeCotizacion(cot));
  if (resuelto.error || !resuelto.items.length) notFound();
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

  const c: CotData = {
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

  return (
    <>
      <SiteHeader variant="mayoreo" />
      <main className="cot-main">
        <CotizacionPago c={c} />
      </main>
      <SiteFooter />
    </>
  );
}
