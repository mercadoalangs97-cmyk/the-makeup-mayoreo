// De dónde llegó la persona. Un solo criterio para el contador de visitas, la
// cotización, el pedido y la referencia que viaja en el mensaje de WhatsApp.

export const FUENTES = [
  "google-ads",
  "otra-pauta",
  "ia-asistente",
  "google-organico",
  "bing-organico",
  "redes",
  "whatsapp",
  "referido",
] as const;
export type Fuente = (typeof FUENTES)[number];

/** La fuente si es una de las nuestras; null si no se sabe ("directo" no es un origen). */
export function fuenteValida(v: unknown): Fuente | null {
  return (FUENTES as readonly string[]).includes(String(v)) ? (v as Fuente) : null;
}

// Letra de cada fuente en "Ref. web: I-1512" (G, O, B, I y R son las mismas
// que usa Termosel). El bot la traduce: si cambia aquí, cambia también en
// makeup-bot/src/ref-web.ts.
export const LETRA: Record<Fuente, string> = {
  "google-ads": "G",
  "otra-pauta": "P",
  "ia-asistente": "I",
  "google-organico": "O",
  "bing-organico": "B",
  redes: "S",
  whatsapp: "W",
  referido: "R",
};

// Asistentes de IA. Sirve igual para el sitio de origen que para utm_source.
function esAsistente(v: string): boolean {
  return (
    v.includes("chatgpt") || v.includes("openai") ||
    v.includes("perplexity") || v.includes("claude") || v.includes("anthropic") ||
    v.includes("gemini") || v.includes("bard") || v.includes("copilot") ||
    v.includes("you.com") || v.includes("poe.com") || v.includes("phind")
  );
}

export function clasificar(
  refHost: string,
  gclid: boolean,
  utmSource: string,
  utmMedium: string
): Fuente | "directo" {
  if (gclid || (utmSource === "google" && utmMedium === "cpc")) return "google-ads";
  if (utmMedium === "cpc" || utmMedium === "ppc") return "otra-pauta";
  const h = refHost.toLowerCase();
  // VA ANTES de "directo": ChatGPT casi siempre llega SIN sitio de origen y
  // solo se reconoce por utm_source=chatgpt.com (nov-dic 2026: Analytics vio
  // 903 sesiones suyas y aquí se contaron 22). Y va antes que Google porque
  // gemini.google.com contiene "google".
  if (esAsistente(utmSource) || esAsistente(h)) return "ia-asistente";
  if (!h) return "directo";
  if (h.includes("google")) return "google-organico";
  if (h.includes("bing") || h.includes("duckduckgo") || h.includes("yahoo")) return "bing-organico";
  if (h.includes("facebook") || h.includes("instagram") || h.includes("tiktok") || h.includes("fb.")) return "redes";
  // l.wl.co es el enlace con el que WhatsApp Business abre las páginas.
  if (h.includes("whatsapp") || h.includes("wa.me") || h === "l.wl.co") return "whatsapp";
  if (h.includes("themakeup.com.mx")) return "directo";
  return "referido";
}
