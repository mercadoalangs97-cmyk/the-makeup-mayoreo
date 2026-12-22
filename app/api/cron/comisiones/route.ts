import { NextResponse } from "next/server";
import { completarComisiones } from "../../../lib/comisionStripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Cron (cada 15 min): rellena la comisión de Stripe en los pedidos que quedaron en $0. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  try {
    const r = await completarComisiones();
    if (r.revisados) console.log("[comisiones]", JSON.stringify(r));
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    console.error("[comisiones]", e instanceof Error ? e.message : e);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
