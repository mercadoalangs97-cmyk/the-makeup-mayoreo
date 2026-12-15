// Origen de la persona en SU navegador (solo la fuente y la fecha, ningún dato
// personal). Nada de aquí puede romper la compra ni el WhatsApp: si falla, se
// sigue sin origen.
import { LETRA, fuenteValida, type Fuente } from "./origen";
import { NEGOCIO } from "./site";

const CLAVE = "mk_origen";
const DIAS = 30;
// Aquí se entra desde el link que ya le mandamos: no dice cómo nos conoció.
const INTERNAS = ["/cotizacion", "/checkout", "/rastreo", "/opinar", "/panel-bot"];
const ENLACE_WPP = `https://wa.me/${NEGOCIO.whatsapp}`;

function leer(): { f: Fuente; t: number } | null {
  try {
    const o = JSON.parse(localStorage.getItem(CLAVE) || "null");
    const f = fuenteValida(o?.f);
    return f && Date.now() - Number(o.t) < DIAS * 864e5 ? { f, t: Number(o.t) } : null;
  } catch {
    return null;
  }
}

export function leerOrigen(): Fuente | null {
  return leer()?.f ?? null;
}

/** Manda el último origen conocido. Volver directo o desde WhatsApp no borra el anterior. */
export function guardarOrigen(fuente: unknown, landing: string): void {
  try {
    const f = fuenteValida(fuente);
    if (!f || INTERNAS.some((p) => landing.startsWith(p))) return;
    if (f === "whatsapp" && leer()) return;
    localStorage.setItem(CLAVE, JSON.stringify({ f, t: Date.now() }));
  } catch {}
}

/** Agrega "Ref. web: I-1512" (fuente y día-mes en que llegó) al mensaje de WhatsApp. Sin origen, queda igual. */
export function conRefWpp(url: string): string {
  try {
    const o = leer();
    if (!o || !url.startsWith(ENLACE_WPP)) return url;
    const texto = new URL(url).searchParams.get("text") || "¡Hola! Vengo de su página web.";
    if (texto.includes("Ref. web:")) return url;
    const d = new Date(o.t);
    const dos = (n: number) => String(n).padStart(2, "0");
    const ref = `${LETRA[o.f]}-${dos(d.getDate())}${dos(d.getMonth() + 1)}`;
    return `${ENLACE_WPP}?text=${encodeURIComponent(`${texto}\n\nRef. web: ${ref}`)}`;
  } catch {
    return url;
  }
}
