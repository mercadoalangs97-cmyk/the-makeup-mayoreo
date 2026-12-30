/**
 * Cron (cada minuto): avisos al celular del panel del bot (18-dic-2026). Hace en el servidor lo que antes hacía el
 * panel abierto con "Activar avisos": avisa cuando una clienta escribe y le toca al equipo contestar.
 *  - "🔴 En tu control": la conversación está escalada y la clienta escribió (cada mensaje nuevo vuelve a avisar).
 *  - "💬 Mensaje nuevo": la clienta espera respuesta (misma regla que la campana "sin responder" del panel:
 *    con el bot atendiendo, solo si pasaron 10 min sin que contestara).
 *  - "📞 pidió videollamada": tocar el aviso abre el chat con los horarios para escoger.
 * Avisa una vez por mensaje: la llave es canal + hora del último mensaje de la clienta (en mk_config "panel_push_avisados").
 *
 * Corre 1,440 veces al día, así que cada lectura de más se nota (29-dic-2026): las dos claves de configuración se leen
 * juntas, solo se piden las conversaciones que pueden dar aviso y la lista de avisados se guarda solo si cambió.
 */
import { NextResponse } from "next/server";
import { createAdminSupabase } from "../../../lib/supabase";
import { CLAVE_SUBS, enviarAviso, guardarConfigJson, leerConfigsJson, type Aviso, type Suscripcion } from "../../../lib/push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CLAVE = "panel_push_avisados";
type Cita = { tipo: string; pedida: string | null; en?: string; estado: string };
type Tema = { motivo: string; fecha: string; abierta?: boolean; cerradaEn?: string };
type Fila = { canal_id: string; nombre: string | null; telefono: string | null; estado: string; ultimo_cliente_en: string | null; ultimo_bot_en: string | null; ignoradaEn: unknown; cita?: Cita | null; escalaciones?: Tema[] | null; escalacion?: Tema | null };

/** Igual que sinResponderDesde() de app/panel-bot/page.tsx. */
function esperando(c: Fila, ahora: number): boolean {
  if (!c.ultimo_cliente_en || c.estado === "pausada" || c.ignoradaEn) return false;
  if (c.ultimo_bot_en && c.ultimo_bot_en >= c.ultimo_cliente_en) return false;
  const ms = ahora - Date.parse(c.ultimo_cliente_en);
  if (c.estado === "bot" && (ms < 10 * 60_000 || ms > 24 * 3600_000)) return false;
  return ms <= 7 * 24 * 3600_000;
}

const nombre = (c: Fila) => c.nombre || c.telefono || "Clienta";
const urlChat = (c: Fila) => `/panel-bot#c=${encodeURIComponent(c.canal_id)}`;
const cuandoCita = (iso: string) => new Date(iso).toLocaleString("es-MX", { timeZone: "America/Mexico_City", weekday: "long", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
/** Llamada o videollamada (22-dic-2026): por escoger horario, o la clienta aceptó el que se le ofreció. */
function avisoCita(c: Fila): { llave: string; aviso: Aviso } | null {
  const cita = c.cita;
  if (!cita || c.ignoradaEn) return null;
  const abiertos = c.escalaciones?.length ? c.escalaciones.filter((t) => !t.cerradaEn) : c.escalacion?.abierta ? [c.escalacion] : [];
  const tema = abiertos.find((t) => t.motivo === "llamada");
  if (cita.estado === "por-elegir" && tema) return {
    llave: `llamada:${c.canal_id}:${tema.fecha}`,
    aviso: { titulo: `📞 ${nombre(c)} pidió ${cita.tipo}`, cuerpo: `${cita.pedida ? `Para el ${cuandoCita(cita.pedida)}` : "No dijo hora"}. Toca para escoger el horario.`, url: urlChat(c), tag: `llamada:${c.canal_id}` },
  };
  if (cita.estado === "confirmada" && cita.en && cita.en !== cita.pedida && Date.parse(cita.en) > Date.now()) return {
    llave: `llamada-ok:${c.canal_id}:${cita.en}`,
    aviso: { titulo: `✅ ${nombre(c)} aceptó la ${cita.tipo}`, cuerpo: `Queda para el ${cuandoCita(cita.en)}`, url: urlChat(c), tag: `llamada:${c.canal_id}` },
  };
  return null;
}

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    console.warn(`[avisos-panel] rechazado: ${secret ? "clave distinta" : "falta CRON_SECRET"}`);
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const config = await leerConfigsJson([CLAVE_SUBS, CLAVE]);
  if (!((config[CLAVE_SUBS] as Suscripcion[] | null) ?? []).length) return NextResponse.json({ ok: true, sinCelulares: true });

  const ahora = Date.now();
  const desde = (h: number) => new Date(ahora - h * 3600_000).toISOString();
  // De los últimos 7 días, solo lo que puede dar aviso: las que no lleva el bot, las del bot de las últimas 24 h
  // (después ya no se avisa, ver esperando()) y las que tienen llamada.
  const sb = createAdminSupabase();
  const { data, error } = await sb.from("mk_conversaciones")
    .select("canal_id,nombre,telefono,estado,ultimo_cliente_en,ultimo_bot_en,ignoradaEn:resumen->ignoradaEn,cita:resumen->cita")
    .gte("ultimo_cliente_en", desde(7 * 24))
    .or(`estado.not.in.(bot,pausada),ultimo_cliente_en.gte.${desde(24)},resumen->cita.not.is.null`)
    .order("ultimo_cliente_en", { ascending: false }).limit(300);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  const filas = (data || []) as Fila[];

  // Los temas escalados pesan y solo se ocupan para las llamadas por escoger horario.
  const porElegir = filas.filter((c) => c.cita?.estado === "por-elegir" && !c.ignoradaEn);
  if (porElegir.length) {
    const t = await sb.from("mk_conversaciones").select("canal_id,escalaciones:resumen->escalaciones,escalacion:resumen->escalacion").in("canal_id", porElegir.map((c) => c.canal_id));
    if (t.error) return NextResponse.json({ ok: false, error: t.error.message }, { status: 500 });
    const temas = new Map((t.data || []).map((x) => [x.canal_id as string, x]));
    for (const c of porElegir) Object.assign(c, temas.get(c.canal_id));
  }

  const pendientes = new Map<string, Fila>();
  const citas = new Map<string, Aviso>();
  for (const c of filas) {
    const cita = avisoCita(c);
    if (cita) citas.set(cita.llave, cita.aviso);
    if (esperando(c, ahora)) pendientes.set(`${c.canal_id}:${c.ultimo_cliente_en}`, c);
  }

  const antes = new Set((config[CLAVE] as string[] | null) ?? []);
  const nuevos = [...pendientes].filter(([k]) => !antes.has(k)).map(([, v]) => v);
  // Lo que ya no está pendiente se olvida; así, si vuelve a pasar, se avisa otra vez.
  const lista = [...pendientes.keys(), ...citas.keys()];
  if (lista.length !== antes.size || lista.some((k) => !antes.has(k))) await guardarConfigJson(CLAVE, lista);
  // Las llamadas van siempre sueltas: hay que escoger la hora.
  const avisos: Aviso[] = [...citas].filter(([k]) => !antes.has(k)).map(([, a]) => a);
  if (!nuevos.length && !avisos.length) return NextResponse.json({ ok: true, nuevos: 0 });

  // Hasta 3 avisos sueltos por vuelta; más que eso, uno solo con el resumen.
  if (nuevos.length <= 3) {
    for (const c of nuevos) avisos.push(c.estado === "escalada"
      ? { titulo: `🔴 En tu control · ${nombre(c)}`, cuerpo: "Te escribió y está esperando que le contestes", url: urlChat(c), tag: c.canal_id }
      : { titulo: `💬 ${nombre(c)}`, cuerpo: "Mensaje nuevo: espera respuesta", url: urlChat(c), tag: c.canal_id });
  } else {
    const esc = nuevos.filter((c) => c.estado === "escalada").length;
    const partes = [esc && `${esc} en tu control`, nuevos.length - esc && `${nuevos.length - esc} sin responder`].filter(Boolean);
    avisos.push({ titulo: "🔔 The Makeup", cuerpo: `Clientas esperando: ${partes.join(" · ")}`, url: "/panel-bot", tag: "resumen" });
  }
  let enviados = 0;
  for (const a of avisos) enviados += (await enviarAviso(a)).enviados;
  return NextResponse.json({ ok: true, nuevos: nuevos.length, avisos: avisos.length, enviados });
}
