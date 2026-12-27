import { NextResponse } from "next/server";
import { datosCotizacion } from "../../../lib/cotDatos";

// Los mismos datos que enseña /cotizacion/[id], para que la página abierta se actualice sola cuando el bot o
// el panel cambian la cotización (26-dic-2026: una clienta seguía viendo el total anterior). Solo lee.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const id = (new URL(req.url).searchParams.get("id") || "").trim().toUpperCase();
  const headers = { "Cache-Control": "no-store" };
  if (!/^[A-Z0-9-]{4,20}$/.test(id)) return NextResponse.json({ error: "Falta la cotización" }, { status: 400, headers });
  try {
    const c = await datosCotizacion(id);
    if (!c) return NextResponse.json({ error: "Cotización no encontrada." }, { status: 404, headers });
    return NextResponse.json(c, { headers });
  } catch (e) {
    console.error("[cotizacion/datos]", e);
    return NextResponse.json({ error: "No se pudo leer" }, { status: 500, headers });
  }
}
