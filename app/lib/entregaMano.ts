import type { createAdminSupabase } from "./supabase";

// (21-dic-2026) Entrega EN MANO: el equipo se ve con la clienta en Sinatel, Bosques o un metro.
// El lugar vive en el pedido (`envio.entrega_mano`), igual que la dirección de los que van por paquetería;
// en la recompra se busca por su teléfono. No confundir con `contra_entrega` (la pide el bot, con 10 % de anticipo).
export type EntregaMano = { lugar: string; nota?: string };

type Sb = ReturnType<typeof createAdminSupabase>;
type Envio = Record<string, unknown>;

const limpio = (v: unknown, n: number) => String(v ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, n);

/** Lo que mandó el panel, limpio; null si no trae un lugar que sirva. */
export function limpiarEntregaMano(v: unknown): EntregaMano | null {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const lugar = limpio(o.lugar, 80);
  if (lugar.length < 3) return null;
  const nota = limpio(o.nota, 160);
  return nota ? { lugar, nota } : { lugar };
}

/** La entrega en mano guardada en un pedido o cotización. */
export function entregaManoDe(envio: unknown): EntregaMano | null {
  return limpiarEntregaMano(((envio || {}) as Envio).entrega_mano);
}

export const esPaqueteriaEnMano = (paqueteria: unknown) => /^entrega en mano/i.test(String(paqueteria || ""));

export type UltimaEntrega = {
  nombre: string | null;
  compras: number;
  /** Dónde se le entregó la última vez en mano (o en contra entrega). */
  mano: (EntregaMano & { fecha: number }) | null;
  /** A dónde se le mandó la última vez por paquetería. */
  direccion: (Record<"calle" | "numero" | "colonia" | "cp" | "ciudad" | "estado" | "referencias" | "email", string> & { fecha: number }) | null;
};

/** Cómo se le entregaron sus compras anteriores a un teléfono. Null si nunca ha comprado. */
export async function ultimaEntrega(sb: Sb, telefono: string): Promise<UltimaEntrega | null> {
  const t = String(telefono || "").replace(/\D/g, "").slice(-10);
  if (t.length !== 10) return null;
  const { data, error } = await sb
    .from("ordenes_web")
    .select("cliente,envio,fecha_pago,creado_en")
    .like("status", "pagado%")
    .or(`wpp.like.*${t},envio->>telefono.like.*${t}`)
    .order("creado_en", { ascending: false })
    .limit(20);
  if (error) throw new Error(error.message);
  if (!data?.length) return null;
  const r: UltimaEntrega = { nombre: null, compras: data.length, mano: null, direccion: null };
  for (const o of data) {
    const e = (o.envio || {}) as Envio;
    const s = (k: string) => String(e[k] ?? "").trim();
    const fecha = Number(o.fecha_pago || o.creado_en) || 0;
    r.nombre ||= String(o.cliente || "").trim() || s("nombre") || null;
    const mano = entregaManoDe(e) || limpiarEntregaMano({ lugar: e.contra_entrega });
    if (mano) r.mano ||= { ...mano, fecha };
    else if (s("calle") && s("cp")) {
      r.direccion ||= {
        calle: s("calle"), numero: s("numero"), colonia: s("colonia"), cp: s("cp"), ciudad: s("ciudad"),
        estado: s("estado"), referencias: s("referencias"), email: s("email"), fecha,
      };
    }
  }
  return r;
}
