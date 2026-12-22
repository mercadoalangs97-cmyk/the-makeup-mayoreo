import { createAdminSupabase } from "./supabase";
import { stripeApi, stripeConfigurado } from "./stripe";

// Red de seguridad: si al avisar el pago Stripe aún no tenía su comisión, el
// pedido queda con mp_fee = 0. Aquí se vuelve a preguntar y se rellena, con su
// gasto (lo mismo que hace procesar_pago_web cuando la comisión sí llega).

type Intento = {
  latest_charge?: { balance_transaction?: { fee?: number; net?: number } | string | null } | string | null;
};

const DIAS = 10;

export async function completarComisiones(): Promise<{ revisados: number; completados: string[]; pendientes: string[] }> {
  const r = { revisados: 0, completados: [] as string[], pendientes: [] as string[] };
  if (!stripeConfigurado()) return r;
  const sb = createAdminSupabase();
  const { data, error } = await sb
    .from("ordenes_web")
    .select("id,mp_payment_id")
    .like("mp_payment_id", "pi_%")
    .eq("mp_fee", 0)
    .gte("fecha_pago", Date.now() - DIAS * 24 * 3600_000)
    .order("fecha_pago", { ascending: false })
    .limit(10);
  if (error) throw new Error(error.message);

  for (const o of data || []) {
    r.revisados++;
    const pago = String(o.mp_payment_id);
    try {
      const pi = await stripeApi<Intento>("GET", `/payment_intents/${pago}`, { expand: ["latest_charge.balance_transaction"] });
      const cargo = typeof pi.latest_charge === "object" ? pi.latest_charge : null;
      const bt = typeof cargo?.balance_transaction === "object" ? cargo.balance_transaction : null;
      if (!bt || typeof bt.fee !== "number" || typeof bt.net !== "number" || bt.fee <= 0) {
        r.pendientes.push(pago);
        continue;
      }
      const fee = bt.fee / 100;
      // El gasto va primero y se busca por el id del pago: si algo falla a la
      // mitad, la siguiente vuelta termina sin duplicarlo.
      const { data: ya, error: eg } = await sb.from("gastos").select("id").like("concepto", `%${pago}%`).limit(1);
      if (eg) throw new Error(eg.message);
      if (!ya?.length) {
        const { error: ei } = await sb.from("gastos").insert({
          id: Date.now(),
          concepto: `Comisión Stripe - pago ${pago}`,
          monto: fee,
          categoria: "Comisiones plataforma",
          fecha: new Date().toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" }),
          usuario: "webhook-stripe",
        });
        if (ei) throw new Error(ei.message);
      }
      const { error: eo } = await sb.from("ordenes_web").update({ mp_fee: fee, mp_neto: bt.net / 100 }).eq("id", o.id).eq("mp_fee", 0);
      if (eo) throw new Error(eo.message);
      r.completados.push(pago);
    } catch (e) {
      console.error("[comisiones]", pago, e instanceof Error ? e.message : e);
      r.pendientes.push(pago);
    }
  }
  return r;
}
