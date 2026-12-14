import { createAdminSupabase } from "./supabase";

export type OpinionPublica = {
  id: string;
  nombre: string;
  ciudad: string | null;
  calificacion: number;
  texto: string;
};

// Solo opiniones REALES: autorizadas por la clienta y marcadas como publicadas
// a mano desde el panel. Si no hay ninguna, la sección no existe.
export async function opinionesPublicadas(limite = 9): Promise<OpinionPublica[]> {
  try {
    const sb = createAdminSupabase();
    const { data } = await sb
      .from("opiniones")
      .select("id,nombre,ciudad,calificacion,texto")
      .eq("publicada", true)
      .eq("autoriza", true)
      .order("creada_en", { ascending: false })
      .limit(limite);
    return (data || []) as OpinionPublica[];
  } catch {
    return [];
  }
}
