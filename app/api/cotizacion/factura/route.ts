import { NextResponse } from "next/server";
import { createAdminSupabase } from "../../../lib/supabase";
import { cargosFactura, facturaDisponible, FACTURA_DESDE_TEXTO } from "../../../lib/factura";

// La clienta marca o quita «Quiero factura (+IVA)» en su cotización, ANTES de pagar (18-dic-2026).
// Se guarda en cotizaciones.envio.factura; el cobro (tarjeta y transferencia) lo lee de ahí.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: { id?: string; factura?: boolean };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }
  const id = String(body.id || "").trim().toUpperCase();
  if (!id) return NextResponse.json({ error: "Falta la cotización" }, { status: 400 });
  const quiere = body.factura === true;
  if (quiere && !facturaDisponible()) {
    return NextResponse.json({ error: `Facturamos las compras a partir del ${FACTURA_DESDE_TEXTO}.` }, { status: 409 });
  }
  const sb = createAdminSupabase();
  const { data: cot } = await sb.from("cotizaciones").select("id,envio,pagada,apartado_monto,transferencia_aviso_en,subtotal,descuento,envio_costo").eq("id", id).maybeSingle();
  if (!cot) return NextResponse.json({ error: "Cotización no encontrada." }, { status: 404 });
  if (cot.pagada) return NextResponse.json({ error: "Esta cotización ya está pagada: la factura se pide antes de pagar." }, { status: 409 });
  if (cot.transferencia_aviso_en) {
    return NextResponse.json({ error: "Ya nos avisaste de tu pago. Si necesitas factura, escríbenos por WhatsApp." }, { status: 409 });
  }
  const envio = { ...((cot.envio || {}) as Record<string, unknown>), factura: quiere };
  // El total guardado también cambia: el bot y el panel lo usan para cuadrar comprobantes y saldos.
  const base = (Number(cot.subtotal) || 0) - (Number(cot.descuento) || 0) + (Number(cot.envio_costo) || 0);
  const total = Math.round((base + (quiere ? cargosFactura(base).iva : 0)) * 100) / 100;
  const { error } = await sb.from("cotizaciones").update({ envio, ...(base > 0 ? { total } : {}) }).eq("id", id);
  if (error) return NextResponse.json({ error: "No se pudo guardar: " + error.message }, { status: 500 });
  return NextResponse.json({ ok: true, factura: quiere });
}
