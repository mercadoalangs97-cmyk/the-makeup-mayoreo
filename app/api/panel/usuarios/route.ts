import { NextResponse } from "next/server";
import { createAdminSupabase, createServerSupabase } from "../../../lib/supabase";

// Equipo del panel de inventario: dar de alta, cambiar de rol y quitar.
//
// (29-dic-2026) El registro abierto de Supabase está apagado: antes el panel daba
// de alta con la llave pública, y con esa misma llave cualquiera podía crearse una
// cuenta y ver los pedidos. Ahora pasa por aquí y solo lo hace un administrador.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};
const json = (d: unknown, s = 200) => NextResponse.json(d, { status: s, headers: CORS });
export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

const ROLES = ["admin", "vendedor", "almacen"];

type Pedido = {
  token?: string;
  accion?: string;
  id?: string;
  nombre?: string;
  email?: string;
  pass?: string;
  rol?: string;
};

export async function POST(req: Request) {
  let b: Pedido;
  try {
    b = await req.json();
  } catch {
    return json({ error: "JSON inválido" }, 400);
  }

  const { data: ses } = b.token
    ? await createServerSupabase().auth.getUser(b.token)
    : { data: { user: null } };
  const yo = ses?.user;
  if (!yo) return json({ error: "Se cerró tu sesión. Vuelve a entrar." }, 401);

  const sb = createAdminSupabase();
  const { data: perfil, error: ep } = await sb.from("tmk_usuarios").select("rol").eq("id", yo.id).maybeSingle();
  if (ep) return json({ error: "No se pudo revisar tu permiso. Inténtalo otra vez." }, 502);
  if (perfil?.rol !== "admin") return json({ error: "Solo un administrador puede hacer esto." }, 403);

  if (b.accion === "crear") {
    const email = String(b.email || "").trim().toLowerCase();
    const nombre = String(b.nombre || "").trim().slice(0, 60);
    const pass = String(b.pass || "");
    const rol = String(b.rol || "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Revisa el correo." }, 400);
    if (!nombre) return json({ error: "Falta el nombre." }, 400);
    if (pass.length < 6) return json({ error: "La contraseña debe tener mínimo 6 caracteres." }, 400);
    if (!ROLES.includes(rol)) return json({ error: "Escoge un rol." }, 400);

    const { data, error } = await sb.auth.admin.createUser({
      email,
      password: pass,
      email_confirm: true,
      user_metadata: { nombre, rol },
    });
    if (error || !data?.user) {
      if (error?.code === "email_exists") return json({ error: "Ya hay una cuenta con ese correo." }, 409);
      if (error?.code === "weak_password") return json({ error: "Esa contraseña es muy fácil. Usa una más larga." }, 400);
      return json({ error: "No se pudo crear la cuenta: " + (error?.message || "sin respuesta") }, 502);
    }
    const { error: e2 } = await sb
      .from("tmk_usuarios")
      .upsert({ id: data.user.id, nombre, rol, email, creado_en: Date.now() });
    if (e2) {
      // Sin su renglón no aparecería en la lista y nadie podría quitarla: mejor no dejarla a medias.
      await sb.auth.admin.deleteUser(data.user.id);
      return json({ error: "No se pudo guardar. No se creó la cuenta; inténtalo otra vez." }, 502);
    }
    return json({ ok: true, id: data.user.id });
  }

  const id = String(b.id || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Falta a quién." }, 400);
  // Quien pide es administrador y no puede quitarse a sí mismo: siempre queda al menos uno.
  if (id === yo.id) return json({ error: "No puedes cambiar ni quitar tu propia cuenta." }, 400);

  if (b.accion === "rol") {
    const rol = String(b.rol || "");
    if (!ROLES.includes(rol)) return json({ error: "Escoge un rol." }, 400);
    const { data, error } = await sb.from("tmk_usuarios").update({ rol }).eq("id", id).select("id");
    if (error) return json({ error: "No se pudo cambiar. Inténtalo otra vez." }, 502);
    if (!data?.length) return json({ error: "Esa persona ya no está en la lista." }, 404);
    return json({ ok: true });
  }

  if (b.accion === "quitar") {
    // Antes solo se borraba el renglón y la cuenta seguía entrando.
    const { error } = await sb.auth.admin.deleteUser(id);
    if (error && error.status !== 404) return json({ error: "No se pudo quitar. Inténtalo otra vez." }, 502);
    const { error: e2 } = await sb.from("tmk_usuarios").delete().eq("id", id);
    if (e2) return json({ error: "Ya no puede entrar, pero sigue en la lista. Vuelve a intentarlo." }, 502);
    return json({ ok: true });
  }

  return json({ error: "Acción desconocida." }, 400);
}
