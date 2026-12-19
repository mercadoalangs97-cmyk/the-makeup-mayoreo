/**
 * Cron (cada minuto): avisos al celular del panel del bot (18-dic-2026). Hace en el servidor lo que antes hacía el
 * panel abierto con "Activar avisos": avisa cuando una clienta escribe y le toca al equipo contestar.
 *  - "🔴 En tu control": la conversación está escalada y la clienta escribió (cada mensaje nuevo vuelve a avisar).
 *  - "💬 Mensaje nuevo": la clienta espera respuesta (misma regla que la campana "sin responder" del panel:
 *    con el bot atendiendo, solo si pasaron 10 min sin que contestara).
 * Avisa una vez por mensaje: la llave es canal + hora del último mensaje de la clienta (en mk_config "panel_push_avisados").
 */
import { NextResponse } from "next/server";
import { createAdminSupabase } from "../../../lib/supabase";
import { enviarAviso, guardarConfigJson, leerConfigJson, suscripciones, type Aviso } from "../../../lib/push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CLAVE = "panel_push_avisados";
type Fila = { canal_id: string; nombre: string | null; telefono: string | null; estado: string; ultimo_cliente_en: string | null; ultimo_bot_en: string | null; ignoradaEn: unknown };

/** Igual que sinResponderDesde() de app/panel-bot/page.tsx. */
function esperando(c: Fila, ahora: number): boolean {
  if (!c.ultimo_cliente_en || c.estado === "pausada" || c.ignoradaEn) return false;
  if (c.ultimo_bot_en && c.ultimo_bot_en >= c.ultimo_cliente_en) return false;
  const ms = ahora - Date.parse(c.ultimo_cliente_en);
  if (c.estado === "bot" && (ms < 10 * 60_000 || ms > 24 * 3600_000)) return false;
  return ms <= 7 * 24 * 3600_000;
}

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    console.warn(`[avisos-panel] rechazado: ${secret ? "clave distinta" : "falta CRON_SECRET"}`);
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  if (!(await suscripciones()).length) return NextResponse.json({ ok: true, sinCelulares: true });

  const ahora = Date.now();
  const { data, error } = await createAdminSupabase().from("mk_conversaciones")
    .select("canal_id,nombre,telefono,estado,ultimo_cliente_en,ultimo_bot_en,ignoradaEn:resumen->ignoradaEn")
    .gte("ultimo_cliente_en", new Date(ahora - 7 * 24 * 3600_000).toISOString())
    .order("ultimo_cliente_en", { ascending: false }).limit(300);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  const pendientes = new Map<string, Fila>();
  for (const c of (data || []) as Fila[]) {
    if (esperando(c, ahora)) pendientes.set(`${c.canal_id}:${c.ultimo_cliente_en}`, c);
  }

  const antes = new Set(await leerConfigJson<string[]>(CLAVE, []));
  const nuevos = [...pendientes].filter(([k]) => !antes.has(k)).map(([, v]) => v);
  // Lo que ya no está pendiente se olvida; así, si vuelve a pasar, se avisa otra vez.
  await guardarConfigJson(CLAVE, [...pendientes.keys()]);
  if (!nuevos.length) return NextResponse.json({ ok: true, nuevos: 0 });

  const nombre = (c: Fila) => c.nombre || c.telefono || "Clienta";
  const avisos: Aviso[] = [];
  // Hasta 3 avisos sueltos por vuelta; más que eso, uno solo con el resumen.
  if (nuevos.length <= 3) {
    for (const c of nuevos) avisos.push(c.estado === "escalada"
      ? { titulo: `🔴 En tu control · ${nombre(c)}`, cuerpo: "Te escribió y está esperando que le contestes", url: `/panel-bot#c=${encodeURIComponent(c.canal_id)}`, tag: c.canal_id }
      : { titulo: `💬 ${nombre(c)}`, cuerpo: "Mensaje nuevo: espera respuesta", url: `/panel-bot#c=${encodeURIComponent(c.canal_id)}`, tag: c.canal_id });
  } else {
    const esc = nuevos.filter((c) => c.estado === "escalada").length;
    const partes = [esc && `${esc} en tu control`, nuevos.length - esc && `${nuevos.length - esc} sin responder`].filter(Boolean);
    avisos.push({ titulo: "🔔 The Makeup", cuerpo: `Clientas esperando: ${partes.join(" · ")}`, url: "/panel-bot", tag: "resumen" });
  }
  let enviados = 0;
  for (const a of avisos) enviados += (await enviarAviso(a)).enviados;
  return NextResponse.json({ ok: true, nuevos: nuevos.length, avisos: avisos.length, enviados });
}
