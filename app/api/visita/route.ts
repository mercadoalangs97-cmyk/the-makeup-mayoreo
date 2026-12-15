import { NextResponse } from "next/server";
import { createAdminSupabase } from "../../lib/supabase";
import { clasificar } from "../../lib/origen";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function host(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export async function POST(req: Request) {
  // Se clasifica en el servidor (lib/origen.ts) y se regresa, para que el
  // navegador lo recuerde hasta que la persona compre o escriba.
  let fuente: string | null = null;
  try {
    const body = await req.json().catch(() => ({}));
    const landing = String(body.landing || "").slice(0, 300);
    const refHost = host(String(body.referrer || ""));

    // Los parámetros de campaña viajan en la primera URL que vio la persona.
    let gclid = false, utmSource = "", utmMedium = "";
    try {
      const q = new URL(landing, "https://www.themakeup.com.mx").searchParams;
      gclid = q.has("gclid") || q.has("gbraid") || q.has("wbraid");
      utmSource = (q.get("utm_source") || "").toLowerCase();
      utmMedium = (q.get("utm_medium") || "").toLowerCase();
    } catch {}

    fuente = clasificar(refHost, gclid, utmSource, utmMedium);
    const sb = createAdminSupabase();
    await sb.from("visitas").insert({
      fuente,
      ref_host: refHost || null,
      landing: landing.split("?")[0] || null,
      gclid,
    });
  } catch {
    // Medir nunca debe romperle el sitio a nadie.
  }
  return NextResponse.json({ ok: true, fuente });
}
