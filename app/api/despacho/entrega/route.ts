import { NextResponse } from "next/server";
import { createAdminSupabase, createServerSupabase } from "../../../lib/supabase";
import { entregaManoDe, limpiarEntregaMano, ultimaEntrega } from "../../../lib/entregaMano";

// Despacho (panel de inventario): entrega EN MANO de un pedido y lo que se sabe de las compras anteriores
// de una clienta. Con la sesión del panel, igual que /api/despacho/lotes.
//   buscar    → { telefono }: dónde se le entregó antes (en mano o por paquetería)
//   guardar   → { ordenId, lugar, nota }: este pedido se entrega en mano ahí
//   quitar    → { ordenId }: vuelve a ir por paquetería
//   entregado / pendiente → { ordenId }
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};
const json = (d: unknown, s = 200) => NextResponse.json(d, { status: s, headers: CORS });
export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

async function usuarioValido(token: string | undefined) {
  if (!token) return false;
  try {
    const { data, error } = await createServerSupabase().auth.getUser(token);
    return !error && Boolean(data?.user);
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  let body: { token?: string; accion?: string; telefono?: string; ordenId?: string; lugar?: string; nota?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "JSON inválido" }, 400);
  }
  if (!(await usuarioValido(body.token))) return json({ error: "Sesión no válida. Vuelve a entrar al panel." }, 401);
  const sb = createAdminSupabase();

  if (body.accion === "buscar") {
    try {
      return json({ ok: true, anterior: await ultimaEntrega(sb, String(body.telefono || "")) });
    } catch (e) {
      console.error("[despacho/entrega] buscar:", e instanceof Error ? e.message : e);
      return json({ error: "No se pudieron buscar sus compras anteriores." }, 500);
    }
  }

  const { data: o, error } = await sb
    .from("ordenes_web")
    .select("id,status,items,envio,enviado,enviado_en,preparado,guia_url,guia_tracking")
    .eq("id", String(body.ordenId || ""))
    .maybeSingle();
  if (error || !o) return json({ error: "Pedido no encontrado." }, 404);
  if (!/^pagado/.test(String(o.status || ""))) return json({ error: "Ese pedido todavía no está pagado." }, 409);

  const envio = { ...((o.envio || {}) as Record<string, unknown>) };
  const previa = entregaManoDe(envio);
  let cambios: Record<string, unknown>;

  if (body.accion === "guardar") {
    const mano = limpiarEntregaMano(body);
    if (!mano) return json({ error: "Escribe en qué lugar se le entrega." }, 400);
    if (o.guia_url || o.guia_tracking) return json({ error: "Este pedido ya tiene guía. Cancélala primero si se lo vas a entregar en mano." }, 409);
    cambios = { envio: { ...envio, entrega_mano: mano } };
  } else if (!previa) {
    return json({ error: "Este pedido no está marcado como entrega en mano." }, 409);
  } else if (body.accion === "quitar") {
    if (o.enviado) return json({ error: "Este pedido ya se entregó. Márcalo pendiente primero." }, 409);
    delete envio.entrega_mano;
    cambios = { envio };
  } else if (body.accion === "entregado") {
    const items = (o.items || []) as { tipo?: string }[];
    if (items.some((i) => i.tipo === "lote") && !o.preparado) {
      return json({ error: "Este pedido trae un LOTE que todavía no se arma. Primero toca «Armar lote» para que se descuenten sus piezas." }, 409);
    }
    const ahora = Date.now();
    cambios = { enviado: true, enviado_en: o.enviado_en || ahora, envio: { ...envio, entregado_en: ahora } };
  } else if (body.accion === "pendiente") {
    delete envio.entregado_en;
    cambios = { enviado: false, enviado_en: null, envio };
  } else {
    return json({ error: "Acción desconocida." }, 400);
  }

  const { data: fila, error: eu } = await sb
    .from("ordenes_web")
    .update(cambios)
    .eq("id", o.id)
    .select("id,envio,enviado,enviado_en")
    .single();
  if (eu) return json({ error: "No se pudo guardar: " + eu.message }, 500);
  return json({ ok: true, orden: fila });
}
