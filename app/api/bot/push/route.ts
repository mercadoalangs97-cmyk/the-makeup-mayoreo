/** Suscribir / quitar / probar los avisos al celular del panel del bot (app/lib/push.ts).
 *  Solo con la sesión de Supabase Auth del personal (la misma del panel). */
import { NextResponse } from "next/server";
import { createServerSupabase } from "../../../lib/supabase";
import { enviarAviso, guardarSuscripcion, quitarSuscripcion, vapidPublica } from "../../../lib/push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function conSesion(req: Request): Promise<string | null> {
  const auth = req.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return null;
  try {
    const { data, error } = await createServerSupabase().auth.getUser(token);
    return error || !data?.user ? null : (data.user.email || data.user.id);
  } catch { return null; }
}

/** Nombre corto de quien activa los avisos (para saber de quién es cada celular). */
const nombreDe = (email: string) => {
  const e = email.toLowerCase();
  if (e.startsWith("mar.") || e.startsWith("mar@")) return "Mar";
  if (e.includes("alan")) return "Alan";
  return e.split("@")[0].slice(0, 40);
};

export async function GET(req: Request) {
  if (!(await conSesion(req))) return NextResponse.json({ ok: false }, { status: 401 });
  return NextResponse.json({ ok: true, publica: vapidPublica() });
}

export async function POST(req: Request) {
  const email = await conSesion(req);
  if (!email) return NextResponse.json({ ok: false }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as {
    accion?: string; suscripcion?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } }; equipo?: string;
  };
  const s = b.suscripcion;
  if (!s?.endpoint || !/^https:\/\//.test(s.endpoint)) return NextResponse.json({ ok: false, error: "Suscripción inválida." }, { status: 400 });
  try {
    if (b.accion === "quitar") { await quitarSuscripcion(s.endpoint); return NextResponse.json({ ok: true }); }
    if (b.accion === "probar") {
      const r = await enviarAviso({ titulo: "🔔 Avisos activos", cuerpo: "Así te llegan los mensajes nuevos y las clientas en tu control.", url: "/panel-bot", tag: "prueba" }, s.endpoint);
      return NextResponse.json({ ok: r.enviados > 0, ...r });
    }
    if (!s.keys?.p256dh || !s.keys?.auth) return NextResponse.json({ ok: false, error: "Suscripción inválida." }, { status: 400 });
    const n = await guardarSuscripcion({
      endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth },
      quien: nombreDe(email), equipo: String(b.equipo ?? "").slice(0, 120),
    });
    return NextResponse.json({ ok: true, total: n });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
