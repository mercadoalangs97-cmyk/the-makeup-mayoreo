/**
 * Avisos al celular del panel del bot (18-dic-2026, Alan: que llegue la notificación aunque el panel esté cerrado).
 * Web Push estándar: el navegador se suscribe desde /panel-bot (AvisosCelular.tsx), aquí se guardan las suscripciones
 * en mk_config y el cron /api/cron/avisos-panel manda el aviso. Solo server-side.
 *
 * Variables: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (npx web-push generate-vapid-keys) y VAPID_CONTACTO opcional.
 */
import webpush, { type PushSubscription } from "web-push";
import { createAdminSupabase } from "./supabase";

export const CLAVE_SUBS = "panel_push_subs";

export interface Suscripcion { endpoint: string; keys: { p256dh: string; auth: string }; quien: string; equipo: string; creado: string }
export interface Aviso { titulo: string; cuerpo: string; url: string; tag: string }

export const vapidPublica = () => process.env.VAPID_PUBLIC_KEY ?? "";
const listo = () => Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

export async function leerConfigJson<T>(clave: string, porDefecto: T): Promise<T> {
  const { data } = await createAdminSupabase().from("mk_config").select("valor").eq("clave", clave).maybeSingle();
  return ((data?.valor as T) ?? porDefecto);
}
/** Varias claves en una sola lectura. La que no exista no viene. */
export async function leerConfigsJson(claves: string[]): Promise<Record<string, unknown>> {
  const { data } = await createAdminSupabase().from("mk_config").select("clave,valor").in("clave", claves);
  return Object.fromEntries((data ?? []).map((x) => [String(x.clave), x.valor as unknown]));
}
export async function guardarConfigJson(clave: string, valor: unknown): Promise<void> {
  const { error } = await createAdminSupabase().from("mk_config").upsert({ clave, valor, actualizado: new Date().toISOString() }, { onConflict: "clave" });
  if (error) throw new Error(error.message);
}

export const suscripciones = () => leerConfigJson<Suscripcion[]>(CLAVE_SUBS, []);

export async function guardarSuscripcion(s: Omit<Suscripcion, "creado">): Promise<number> {
  const l = (await suscripciones()).filter((x) => x.endpoint !== s.endpoint);
  l.push({ ...s, creado: new Date().toISOString() });
  await guardarConfigJson(CLAVE_SUBS, l);
  return l.length;
}

export async function quitarSuscripcion(endpoint: string): Promise<void> {
  await guardarConfigJson(CLAVE_SUBS, (await suscripciones()).filter((x) => x.endpoint !== endpoint));
}

/** Manda el aviso a todos los celulares suscritos (o a uno). Quita las suscripciones que el navegador ya dio de baja. */
export async function enviarAviso(aviso: Aviso, soloEndpoint?: string): Promise<{ enviados: number; fallidos: number }> {
  if (!listo()) throw new Error("Faltan VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY.");
  webpush.setVapidDetails(process.env.VAPID_CONTACTO ?? "mailto:ventas@themakeup.com.mx", process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  const subs = (await suscripciones()).filter((s) => !soloEndpoint || s.endpoint === soloEndpoint);
  let enviados = 0, fallidos = 0;
  const muertas: string[] = [];
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification(s as unknown as PushSubscription, JSON.stringify(aviso), { TTL: 60 * 60, urgency: "high" });
      enviados++;
    } catch (e) {
      fallidos++;
      const st = (e as { statusCode?: number }).statusCode;
      if (st === 404 || st === 410) muertas.push(s.endpoint);
    }
  }));
  if (muertas.length) await guardarConfigJson(CLAVE_SUBS, (await suscripciones()).filter((x) => !muertas.includes(x.endpoint)));
  return { enviados, fallidos };
}
