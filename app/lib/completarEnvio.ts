import type { createAdminSupabase } from "./supabase";

/**
 * Pedido pagado al que le faltaba la dirección (envio.faltan_datos): se completa con la ficha del chat de la
 * cotización, que la llena el bot o el equipo en el panel. Guarda el pedido si encontró algo y devuelve el envío.
 */
export async function completarEnvio(
  sb: ReturnType<typeof createAdminSupabase>,
  orden: { id: string; envio?: unknown }
): Promise<Record<string, unknown>> {
  const env = { ...((orden.envio || {}) as Record<string, unknown>) };
  if (!Array.isArray(env.faltan_datos) || !env.faltan_datos.length || !env.cotizacion) return env;
  const { data: cb } = await sb.from("mk_cotizaciones").select("canal_id").eq("id", String(env.cotizacion)).maybeSingle();
  if (!cb?.canal_id) return env;
  const { data: conv } = await sb.from("mk_conversaciones").select("telefono").eq("canal_id", cb.canal_id).maybeSingle();
  const tel = String(conv?.telefono || "").replace(/\D/g, "").slice(-10);
  const claves = [cb.canal_id, ...(tel.length === 10 ? [tel] : [])];
  const { data: fichas } = await sb
    .from("mk_clientes")
    .select("nombre,telefono,calle,numero,colonia,referencias,actualizada")
    .in("clave", claves)
    .order("actualizada", { ascending: false });
  let cambio = false;
  for (const k of ["nombre", "telefono", "calle", "numero", "colonia", "referencias"] as const) {
    if (String(env[k] || "").trim()) continue;
    const v = (fichas || []).map((f) => String(f[k] || "").trim()).find(Boolean);
    if (v) { env[k] = v; cambio = true; }
  }
  if (!cambio) return env;
  const faltan = (env.faltan_datos as string[]).filter((k) => !String(env[k] || "").trim());
  if (faltan.length) env.faltan_datos = faltan;
  else delete env.faltan_datos;
  await sb.from("ordenes_web").update({ envio: env }).eq("id", orden.id);
  return env;
}
