"use client";
import { LOTES } from "@/app/lib/lotes";
import LinkOpinion from "./LinkOpinion";
import { AvisosCelular, pushActivo } from "./AvisosCelular";
import ElegirCita, { CitaAgendada, type Cita } from "./ElegirCita";
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import InputNumero from "@/app/components/InputNumero";

// Panel del bot vendedor: conversaciones de WhatsApp y Telegram, propuestas
// por aprobar (modo copiloto), lotes con foto y cotizaciones del bot. Entra
// con el mismo usuario y contraseña del panel de inventario.

type Conv = {
  canal_id: string; canal: string; nombre: string | null; telefono: string | null; estado: string; cotizacion_id: string | null;
  lote_id: string | null; ultimo_cliente_en: string | null; ultimo_bot_en: string | null; resumen: Record<string, unknown> | null;
  etapa?: string; compras?: number; total_compras?: number; origen?: string | null; creada?: string;
  // CRM (26-oct-2026)
  monto?: number | null; pagada?: boolean; apartado?: number; motivo_escalacion?: string | null; aviso_abierto?: string | null; plantillas_pendientes?: string[];
  etiquetas?: string[] | null;
  // Spam (sql/03 del bot; sin la columna vale resumen.ignoradaEn).
  ignorada?: boolean | null;
};
type Rapida = { t: string; x: string };
type Etiqueta = { id: string; nombre: string; color: string };
// Ajustes del panel (mk_config; se guardan por el bot con la acción "config").
type Config = { modo: string; respuestas_rapidas: Rapida[]; etiquetas: Etiqueta[]; etiquetas_listas: boolean; estilo: { instrucciones: string }; reglas: string[]; reglas_propuestas: string[]; correcciones: number; bot_secret: boolean; tope_ia_usd: number; gasto_ia_hoy: { usd: number; llamadas: number }; recompra_dias?: number | null };
/** ¿La marcaron como spam? */
const esIgnorada = (c: Conv | null | undefined) => Boolean(c?.ignorada || (c?.resumen as { ignoradaEn?: string | null } | null)?.ignoradaEn);
type PlantillaMeta = { nombre: string; idioma: string; categoria: string; cuerpo: string; variables: number };
type Kpis = { dias: number; conversaciones: number; nuevas: number; cotizadas: number; apartadas: number; pagadas: number; sin_atender: number; por_confirmar: number; ventas: number; n_ventas: number; ticket: number };
type Clienta = { telefono: string; nombre: string | null; ciudad: string | null; notas: string | null; canal_id: string | null; ultimo_contacto: string | null; compras: number; total: number; ultima: number; primera?: number; detalle?: { total: number; fecha: number; que: string }[] };
const CAMPOS = [
  ["nombre", "Nombre"], ["telefono", "Teléfono de contacto"], ["email", "Correo"], ["calle", "Calle"], ["numero", "Número"],
  ["colonia", "Colonia"], ["cp", "Código postal"], ["municipio", "Municipio / alcaldía"], ["estado", "Estado"], ["referencias", "Referencias"],
] as const;
type CampoFicha = (typeof CAMPOS)[number][0];
type Ficha = ({ clave: string; notas: string | null; actualizada?: string } & Partial<Record<CampoFicha, string | null>>) | null;
type CotChat = { id: string; lote_id: string | null; total: number | null; link: string | null; creada: string; seguimientos: number; cerrada: boolean; sitio: Cot["sitio"] };

// Respuestas rápidas mientras carga la configuración (las editables viven en Ajustes).
const RAPIDAS: Rapida[] = [
  { t: "Pedir CP", x: "¿Me compartes tu código postal para cotizarte el envío?" },
  { t: "Datos de envío", x: "Para mandarte tu pedido necesito tu nombre completo, calle y número, colonia, código postal, ciudad y un teléfono de contacto." },
  { t: "Lo reviso", x: "Déjame revisarlo y en un momento te confirmo." },
  { t: "Formas de pago", x: "En el link puedes pagar por transferencia o en OXXO. En cuanto se refleje te aviso por aquí." },
  { t: "Foto antes de enviar", x: "Antes de enviarlo te mando foto de tu lote ya armado." },
  { t: "Ya salió", x: "Tu pedido ya salió. Te paso la guía por aquí para que lo rastrees." },
];

/**
 * La clienta escribió y nadie le ha contestado. En control del equipo cuenta siempre (hasta 7 días);
 * con el bot atendiendo, solo entre 10 min (el bot tarda 1.5-6 min como persona) y 24 h; pausadas no cuentan.
 */
function sinResponderDesde(c: Conv | null | undefined): number | null {
  if (!c?.ultimo_cliente_en || c.estado === "pausada") return null;
  if (c.ultimo_bot_en && c.ultimo_bot_en >= c.ultimo_cliente_en) return null;
  const ms = Date.now() - Date.parse(c.ultimo_cliente_en);
  if (c.estado === "bot" && (ms < 10 * 60_000 || ms > 24 * 3600_000)) return null;
  if (ms > 7 * 24 * 3600_000) return null;
  return ms;
}
const VENTANA = 24 * 3600_000;
/** Ventana de 24 h de WhatsApp: ms que quedan (negativo = cerrada). null si no es WhatsApp. */
function quedaVentana(c: Conv | null | undefined): number | null {
  if (!c || !c.canal_id.startsWith("wa:")) return null;
  if (!c.ultimo_cliente_en) return -1;
  return Date.parse(c.ultimo_cliente_en) + VENTANA - Date.now();
}
const duracion = (ms: number) => { const m = Math.max(0, Math.round(ms / 60000)); return m < 60 ? `${m} min` : m < 48 * 60 ? `${Math.floor(m / 60)} h ${m % 60 ? (m % 60) + " min" : ""}`.trim() : `${Math.round(m / 1440)} d`; };
/** Nombre de pila para el link de opinión (vacío si el del perfil no es un nombre: emojis, iniciales). */
const nombreOpinion = (n?: string | null) => { const p = (n || "").replace(/[^\p{L}\s]/gu, " ").trim().split(/\s+/)[0] || ""; return p.length >= 3 ? p[0].toUpperCase() + p.slice(1).toLowerCase() : ""; };
/** Lo más reciente que compró, si es una sola cosa ("Lote de 10 piezas (L-1220)"). */
const compraOpinion = (d?: { fecha: number; que: string }[] | null) => { const u = [...(d || [])].sort((a, b) => b.fecha - a.fecha)[0]?.que || ""; return u.includes(" + ") || u.length > 80 ? "" : u; };
type Compras = { n: number; total: number; ultima: number; detalle: { total: number; fecha: number; que: string; mano?: string }[] } | null;

// Etapas del CRM (las calcula el servidor con lo que ya se sabe de cada chat).
// Embudo (26-oct-2026): una etapa por conversación; el orden es el del tablero.
const ETAPAS: Record<string, { t: string; c: string; i: string; ayuda: string }> = {
  contacto: { t: "Solo contacto", c: "#9ca3af", i: "🆕", ayuda: "Escribió, sin cotización" },
  cotizada: { t: "Cotizada", c: "#3b82f6", i: "📄", ayuda: "Tiene link sin pagar" },
  seguimiento: { t: "Seguimiento", c: "#0d9488", i: "⏳", ayuda: "Pidió tiempo para decidir; se le escribe a las 48 h" },
  sin_atender: { t: "Escalada sin atender", c: "#e11d48", i: "🚨", ayuda: "El bot la pasó al equipo y nadie ha contestado" },
  en_control: { t: "En tu control", c: "#e0a000", i: "🙋", ayuda: "La atiende alguien del equipo" },
  por_confirmar: { t: "Pago por confirmar", c: "#ea580c", i: "💸", ayuda: "Dijo que transfirió o mandó comprobante" },
  apartada: { t: "Apartada", c: "#8b5cf6", i: "🔒", ayuda: "Pagó el anticipo" },
  compro: { t: "Compró", c: "#16a34a", i: "✅", ayuda: "Ya pagó (incluye clientas que regresan)" },
  perdida: { t: "Perdida", c: "#6b7280", i: "❌", ayuda: "Dijo que no" },
};
const ORDEN_EMBUDO = ["contacto", "cotizada", "seguimiento", "sin_atender", "en_control", "por_confirmar", "apartada", "compro", "perdida"] as const;
const FILTROS = ["todas", "sin responder", "sin leer", "plantilla por mandar", ...ORDEN_EMBUDO] as const;
const PERIODOS: [number, string][] = [[7, "7 días"], [30, "30 días"], [45, "45 días"], [90, "90 días"], [365, "1 año"], [0, "Todo"]];
const fechaCorta = (ms: number | null | undefined) => (ms ? new Date(ms).toLocaleDateString("es-MX", { timeZone: "America/Mexico_City", day: "numeric", month: "short", year: "2-digit" }) : "—");
/** Segmento de una clienta según sus compras. */
function segmento(c: Clienta): { k: string; t: string; c: string } {
  const dias = c.ultima ? (Date.now() - c.ultima) / 86400000 : null;
  if (!c.compras) return { k: "sin_compra", t: "Sin compra", c: "#9ca3af" };
  if (c.compras >= 3 || c.total >= 10000) return { k: "vip", t: "VIP", c: "#db2777" };
  if (dias != null && dias > 45) return { k: "inactiva", t: "Inactiva", c: "#6b7280" };
  if (c.compras >= 2) return { k: "recurrente", t: "Recurrente", c: "#16a34a" };
  return { k: "una", t: "1 compra", c: "#3b82f6" };
}
/** Descarga un CSV (Excel lo abre con acentos gracias al BOM). */
function bajarCsv(nombre: string, filas: (string | number)[][]) {
  const csv = "\ufeff" + filas.map((f) => f.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ---------- copia local: al abrir el panel se pinta al instante con lo último que viste ---------- */
const CACHE_KEY = "pb-cache-v1";
type CacheLocal = { convs: Conv[]; pends: Pend[]; modo: string; hilos: [string, HiloT][] };
function leerCache(): CacheLocal | null {
  try { const c = JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); return c && Array.isArray(c.convs) ? c : null; } catch { return null; }
}
function borrarCache() { try { localStorage.removeItem(CACHE_KEY); } catch { /* sin storage */ } }

/* ---------- "visto" por dispositivo: qué mensajes de clientas ya viste en ESTE panel ---------- */
const VISTO_KEY = "pb-visto-v1";
function leerVisto(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(VISTO_KEY) || "{}"); } catch { return {}; }
}
function guardarVisto(v: Record<string, string>) {
  try { localStorage.setItem(VISTO_KEY, JSON.stringify(v)); } catch { /* modo privado */ }
}

/* ---------- sonido de aviso (Web Audio; en iPhone se desbloquea con el botón de activar avisos) ---------- */
let audioCtx: AudioContext | null = null;
function desbloquearAudio() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx ||= new AC();
    void audioCtx.resume();
  } catch { /* sin audio */ }
}
function sonar() {
  try {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    [880, 1320].forEach((f, i) => {
      const o = audioCtx!.createOscillator(); const g = audioCtx!.createGain();
      o.frequency.value = f; o.type = "sine";
      g.gain.setValueAtTime(0.0001, now + i * 0.16); g.gain.exponentialRampToValueAtTime(0.25, now + i * 0.16 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.16 + 0.15);
      o.connect(g); g.connect(audioCtx!.destination); o.start(now + i * 0.16); o.stop(now + i * 0.16 + 0.16);
    });
  } catch { /* sin audio */ }
}
type Msg = { id: number; direccion: "in" | "out"; tipo: string; texto: string | null; media: { lote_id?: string; url?: string; tg_file_id?: string; autor?: string; doc_url?: string; doc_nombre?: string } | null; por: string; creado: string; ext_id?: string | null };
type HiloT = { mensajes: Msg[]; conversacion: Conv | null; cotizacion: Record<string, unknown> | null; lote: Lote | null; clienta?: Ficha; claveFicha?: string; cotizaciones?: CotChat[]; compras?: Compras; programados?: Programado[]; cargando?: boolean };
/** (Bloque 2) Mensaje programado por el equipo (mk_config.programados; lo manda el bot a su hora). */
type Programado = { id: string; en: string; canalId: string; usuario: string; textos: string[]; indicacion?: string | null; estado: string; nota?: string; hecho?: string };
/** (Bloque 2) Tema que el bot le pasó al equipo; puede haber varios abiertos por chat. */
type Tema = { id: string; motivo: string; resumen: string; fecha: string; vence?: string; abierta?: boolean; cerradaEn?: string };
type PlantillaSug = { clave: string; params: string[]; texto: string; en: string };
const NOMBRE_PLANTILLA: Record<string, string> = {
  seguimiento1: "Seguimiento 1", seguimiento2: "Seguimiento 2 (día 3)", seguimiento3: "Seguimiento 3 (día 6)", lote_liberado: "Lote liberado",
  opinion: "Pedir opinión", lista_espera: "Ya hay lo que esperaba", saludo: "Saludo", cotizacion_web: "Pedido de la página",
  recompra: "Lotes nuevos (recompra)", apartado: "Recordatorio de apartado", pidio_tiempo: "Pidió tiempo (48 h)", retomar: "Retomar",
};
type ResumenB2 = { plantillasSugeridas?: PlantillaSug[]; escalacion?: { motivo: string; resumen: string; fecha: string; abierta?: boolean; vence?: string } | null; escalaciones?: Tema[]; indicacion?: { texto: string; en: string; por: string } | null; optOutEn?: string | null; optOutCita?: string | null; cita?: Cita | null };
/** Temas abiertos (con la lista nueva o, en chats de antes, la escalación única). */
function temasAbiertos(cv: Conv | null | undefined): Tema[] {
  const r = (cv?.resumen ?? {}) as ResumenB2;
  if (r.escalaciones?.length) return r.escalaciones.filter((t) => !t.cerradaEn);
  return r.escalacion?.abierta ? [{ ...r.escalacion, id: r.escalacion.fecha }] : [];
}
const noMolestar = (cv: Conv | null | undefined) => Boolean((cv as { no_molestar?: boolean } | null)?.no_molestar || ((cv?.resumen ?? {}) as ResumenB2).optOutEn);
const fechaB2 = (iso: string) => new Date(iso).toLocaleString("es-MX", { timeZone: "America/Mexico_City", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
/** "AAAA-MM-DDTHH:mm" en hora local del navegador, para <input type="datetime-local">. */
function localInput(ms: number) {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
type Pend = { id: number; canal_id: string; texto: string; adjunto: { tipo: string; lote_id: string } | null; creado: string };
type Lote = { id: string; nombre: string; piezas: number; precio: number; tipo: string; descripcion: string | null; fotos: { url: string }[]; estado: string; apartado_para: string | null; apartado_hasta: string | null; cotizacion_id: string | null; vendido_a: string | null; salida_registrada: boolean; creado_en: string };
type Cot = { id: string; canal_id: string; lote_id: string | null; total: number | null; link: string | null; creada: string; seguimientos: number; cerrada: boolean; sitio: { cliente_nombre: string | null; total: number; vistas: number | null; pago_click_en: number | null; pagada: boolean | null; transferencia_aviso_en: number | null; apartado_monto: number | null; apartado_pago_id?: string | null } | null; web?: boolean };

/**
 * Orden de la pestaña Lotes (para ver de un vistazo qué falta armar): labiales, solo e.l.f. y surtidos, cada uno de
 * menos a más piezas; al final los vendidos y retirados. Un tamaño que ya se ha manejado y hoy no tiene
 * ninguno disponible sale con 0.
 */
function gruposDeLotes(lotes: Lote[]) {
  const num = (id: string) => Number(id.replace(/\D/g, "")) || 0;
  const fuera = (l: Lote) => l.estado === "vendido" || l.estado === "retirado";
  const tipos = [{ t: "Labiales", es: (l: Lote) => l.tipo === "labiales" }, { t: "Solo e.l.f.", es: (l: Lote) => l.tipo === "elf" }, { t: "Surtidos", es: (l: Lote) => l.tipo !== "labiales" && l.tipo !== "elf" }];
  const grupos = tipos.flatMap(({ t, es }) => {
    const deTipo = lotes.filter(es);
    return [...new Set(deTipo.map((l) => l.piezas))].sort((a, b) => a - b).map((pz) => {
      const items = deTipo.filter((l) => l.piezas === pz && !fuera(l)).sort((a, b) => num(b.id) - num(a.id));
      return { clave: `${t}-${pz}`, titulo: `${t} de ${pz}`, disponibles: items.filter((l) => l.estado === "disponible").length as number | null, items };
    });
  });
  const cerrados = lotes.filter(fuera).sort((a, b) => Number(a.estado === "retirado") - Number(b.estado === "retirado") || num(b.id) - num(a.id));
  if (cerrados.length) grupos.push({ clave: "cerrados", titulo: "Vendidos y retirados", disponibles: null, items: cerrados });
  return grupos;
}

/** Precio de la lista para ese tipo y tamaño. Solo e.l.f. no tiene precio de lista: se escribe. */
const precioDeLista = (tipo: string, piezas: number) => tipo === "elf" ? null : LOTES.find((l) => l.piezas === piezas && (tipo === "labiales" ? l.tipo === "labiales" : l.tipo !== "labiales"))?.precio ?? null;
const MARCAS_LOTE = ["e.l.f.", "NYX", "Maybelline", "L'Oréal", "Pixi", "Starface", "Revlon", "Milani", "CoverGirl", "Wet n Wild"];

/** Alta de un lote armado desde la pestaña Lotes (11-dic-2026): foto, tipo, piezas, precio y marcas. */
function NuevoLote({ subir, crear, ocupado }: { subir: (f: File) => Promise<string>; crear: (d: Record<string, unknown>) => Promise<boolean>; ocupado: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const [tipo, setTipo] = useState("mixto");
  const [piezas, setPiezas] = useState("");
  const [precio, setPrecio] = useState("");
  const [marcas, setMarcas] = useState<string[]>([]);
  const [foto, setFoto] = useState<{ f: File; vista: string } | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => () => { if (foto) URL.revokeObjectURL(foto.vista); }, [foto]);
  const ponerLista = (t: string, pz: string) => { const x = precioDeLista(t, Number(pz)); setPrecio(x ? String(x) : ""); };
  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (subiendo) return;
    const pz = Number(piezas), pr = Number(precio);
    if (!foto) return setError("Falta la foto del lote");
    if (!Number.isInteger(pz) || pz < 1) return setError("Falta cuántas piezas trae");
    if (!(pr > 0)) return setError("Falta el precio");
    if (tipo !== "elf" && !marcas.length) return setError("Elige al menos una marca: el bot se las dice a la clienta");
    setError(""); setSubiendo(true);
    try {
      const url = await subir(foto.f);
      const lista = tipo === "elf" ? ["e.l.f."] : marcas;
      const descripcion = `${tipo === "labiales" ? `${pz} de labios · ` : tipo === "elf" ? "Solo " : ""}${lista.join(", ")}`;
      // Se cierra y limpia solo si quedó guardado.
      if (await crear({ tipo, piezas: pz, precio: pr, descripcion, fotos: [url] })) { setFoto(null); setPiezas(""); setPrecio(""); setMarcas([]); setAbierto(false); }
      else setError("No se guardó el lote. Revisa el aviso de arriba e inténtalo otra vez.");
    } catch (x) { setError((x as Error).message); } finally { setSubiendo(false); }
  }
  if (!abierto) return <div className="pb-nuevo"><button className="primario" onClick={() => setAbierto(true)}>➕ Agregar lote</button></div>;
  return (
    <form className="pb-nuevo abierto" onSubmit={guardar}>
      <label className="foto">
        {foto ? <img src={foto.vista} alt="Foto del lote" /> : <span>📷 Elegir foto</span>}
        <input type="file" accept="image/*" aria-label="Foto del lote" onChange={(e) => { const f = e.target.files?.[0]; if (f) setFoto({ f, vista: URL.createObjectURL(f) }); e.target.value = ""; }} />
      </label>
      <div className="campos">
        <div className="fila">
          <label>Tipo<select value={tipo} onChange={(e) => { setTipo(e.target.value); ponerLista(e.target.value, piezas); }}><option value="mixto">Surtido</option><option value="labiales">Labiales</option><option value="elf">Solo e.l.f.</option></select></label>
          <label>Piezas<InputNumero inputMode="numeric" min={1} max={1000} value={piezas} onChange={(e) => { setPiezas(e.target.value); ponerLista(tipo, e.target.value); }} /></label>
          <label>Precio<InputNumero inputMode="numeric" min={1} value={precio} onChange={(e) => setPrecio(e.target.value)} /></label>
        </div>
        {tipo !== "elf" && <div className="marcas">{MARCAS_LOTE.map((m) => <label key={m}><input type="checkbox" checked={marcas.includes(m)} onChange={() => setMarcas((v) => v.includes(m) ? v.filter((x) => x !== m) : [...v, m])} /> {m}</label>)}</div>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="fila"><button className="primario" type="submit" disabled={subiendo || ocupado}>{subiendo ? "Guardando…" : "Guardar lote"}</button><button type="button" disabled={subiendo} onClick={() => { setAbierto(false); setError(""); }}>Cancelar</button></div>
      </div>
    </form>
  );
}

/** Achica una imagen a máx 1600 px y la pasa a JPEG (sirve también para HEIC en Safari). */
async function achicarFoto(f: File): Promise<Blob> {
  const url = URL.createObjectURL(f);
  try {
    const img = await new Promise<HTMLImageElement>((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error("No pude abrir la foto")); i.src = url; });
    const esc = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * esc); c.height = Math.round(img.naturalHeight * esc);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob>((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error("No pude convertir la foto"))), "image/jpeg", 0.85));
  } finally {
    URL.revokeObjectURL(url);
  }
}

const fmx = (n: number | null | undefined) => (n == null ? "—" : "$" + Number(n).toLocaleString("es-MX", { maximumFractionDigits: 0 }));
const hace = (iso: string | null | undefined) => {
  if (!iso) return "—";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return "ahora";
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h`;
  return `${Math.round(h / 24)} d`;
};
const hora = (iso: string) => new Date(iso).toLocaleString("es-MX", { timeZone: "America/Mexico_City", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const canalIcono = (c: string) => (c.startsWith("wa:") ? "🟢" : "🔵");
const estadoCot = (s: Cot["sitio"]) => !s ? "?" : s.pagada ? "PAGADA" : s.transferencia_aviso_en ? "dice que transfirió" : Number(s.apartado_monto) > 0 ? "apartada" : s.pago_click_en ? "le dio a pagar" : (s.vistas ?? 0) ? `vista ${s.vistas}×` : "sin abrir";

// Los formateadores se crean una vez: con toLocale…String se armaba uno por mensaje en cada redibujo.
const FMT_DIA = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", weekday: "long", day: "numeric", month: "long" });
const FMT_HORA = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", hour: "2-digit", minute: "2-digit" });
const diaDe = (iso: string) => FMT_DIA.format(new Date(iso));
const horaDe = (iso: string) => FMT_HORA.format(new Date(iso));

/** Un mensaje del chat. memo: escribir en la caja ya no vuelve a dibujar los 150 mensajes del hilo. */
const Mensaje = memo(function Mensaje({ m, dia, nombre, borrable, borrar }: { m: Msg; dia: string; nombre: string; borrable: boolean; borrar: (extId: string) => void }) {
  const cab = dia ? <div className="pb-dia">{dia[0].toUpperCase() + dia.slice(1)}</div> : null;
  if (m.tipo === "evento") return <div className="pb-grupo">{cab}<div className="pb-evento">{m.texto} · {horaDe(m.creado)}</div></div>;
  const autor = m.direccion === "in" ? nombre : m.media?.autor || (m.por === "alan" ? "Equipo" : m.por === "bot" ? "Bot" : m.por);
  return (
    <div className="pb-grupo">
      {cab}
      <div className={"pb-msg " + (m.direccion === "in" ? "in" : m.por === "alan" ? "alan" : m.por === "sistema" ? "sis" : "bot")}>
        {m.tipo === "fotos" && m.media?.lote_id !== "panel" && <div className="tag">📷 fotos del {m.media?.lote_id}</div>}
        {m.media?.url && <img className="foto" src={m.media.url} alt="" loading="lazy" decoding="async" />}
        {m.media?.doc_url && <a className="tag" href={m.media.doc_url} target="_blank" rel="noreferrer">📄 {m.media.doc_nombre || "Abrir PDF"}</a>}
        {m.tipo === "photo" && !m.media?.url && <div className="tag">📎 foto de la clienta</div>}
        {!(m.media?.doc_url && m.texto === `📄 ${m.media.doc_nombre}`) && <div className="txt">{m.texto}</div>}
        <div className="meta">{autor} · {horaDe(m.creado)}
          {borrable && <button className="borrar" title="Borrar para la clienta (solo Telegram)" onClick={() => borrar(m.ext_id!)}>🗑</button>}
        </div>
      </div>
    </div>
  );
});

export default function PanelBot() {
  const sb = useMemo<SupabaseClient | null>(() => {
    const u = process.env.NEXT_PUBLIC_SUPABASE_URL, k = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    return u && k ? createClient(u, k, { auth: { persistSession: true, storageKey: "panel-bot-auth" } }) : null;
  }, []);
  const [token, setToken] = useState<string | null>(null);
  // Mientras se revisa la sesión guardada (a veces hay que renovarla) no se enseña el acceso: se pinta lo último que viste.
  const [revisando, setRevisando] = useState(true);
  const [email, setEmail] = useState(""); const [pass, setPass] = useState(""); const [errLogin, setErrLogin] = useState("");
  const [tab, setTab] = useState<"embudo" | "chats" | "clientas" | "lotes" | "cots" | "ajustes">("embudo");
  // Celular (17-dic-2026): hoja de "Más" de la barra de abajo.
  const [masMovil, setMasMovil] = useState(false);
  const [config, setConfig] = useState<Config | null>(null);
  const [filtroEtiqueta, setFiltroEtiqueta] = useState("");
  // Hilo: mensaje sugerido para reactivar y selector de plantillas (ventana cerrada).
  const [reactivarTxt, setReactivarTxt] = useState<string | null>(null);
  // (Bloque 2) Formulario de mensaje programado del chat abierto.
  const [prog, setProg] = useState<{ en: string; texto: string; tipo: "texto" | "indicacion" } | null>(null);
  const [plantillasMeta, setPlantillasMeta] = useState<PlantillaMeta[] | null>(null);
  const [plantillaSel, setPlantillaSel] = useState<{ nombre: string; params: string[] } | null>(null);
  const [dias, setDias] = useState(45);
  const [kpis, setKpis] = useState<Kpis | null>(null);
  const [canalVer, setCanalVer] = useState<"todos" | "wa" | "tg">("todos");
  const [soloSinResp, setSoloSinResp] = useState(false);
  const [segVer, setSegVer] = useState("todos");
  const [ordenCli, setOrdenCli] = useState<"total" | "compras" | "ultima" | "contacto">("total");
  const [abierta, setAbierta] = useState<string | null>(null);
  const [limiteLista, setLimiteLista] = useState(80);
  const [colAbiertas, setColAbiertas] = useState<Record<string, boolean>>({});
  const [filtroEtapa, setFiltroEtapa] = useState<(typeof FILTROS)[number]>("todas");
  const [visto, setVisto] = useState<Record<string, string>>({});
  const [avisosOn, setAvisosOn] = useState(false);
  // (18-dic-2026) Si este navegador ya recibe avisos push (AvisosCelular), el aviso lo manda el servidor: aquí solo suena.
  const pushRef = useRef(false);
  const alCambiarPush = useCallback((v: boolean) => { pushRef.current = v; }, []);
  const [opinion, setOpinion] = useState<{ nombre?: string; compra?: string } | null>(null); // ventana "Link de opinión"
  const cerrarOpinion = useCallback(() => setOpinion(null), []);
  const [clientas, setClientas] = useState<Clienta[]>([]);
  const [notas, setNotas] = useState(""); const [notasCanal, setNotasCanal] = useState<string | null>(null);
  const previoRef = useRef<Record<string, string> | null>(null);
  const [convs, setConvs] = useState<Conv[]>([]); const [pends, setPends] = useState<Pend[]>([]); const [modo, setModo] = useState("copiloto");
  const [sel, setSel] = useState<string | null>(null);
  const [hilo, setHilo] = useState<HiloT | null>(null);
  // Velocidad: los chats ya abiertos se guardan en memoria y se muestran al instante al volver;
  // la respuesta de un chat que ya no está abierto no pisa al actual.
  const hilosRef = useRef(new Map<string, HiloT>());
  // Copia local: lista + los 15 chats abiertos más recientes, guardada 1.5 s después del último cambio.
  const cacheTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listaRef = useRef<{ convs: Conv[]; pends: Pend[]; modo: string } | null>(null);
  const guardarCache = useCallback((convsAhora?: Conv[], pendsAhora?: Pend[], modoAhora?: string) => {
    if (convsAhora) listaRef.current = { convs: convsAhora, pends: pendsAhora ?? [], modo: modoAhora ?? "copiloto" };
    if (cacheTimer.current) clearTimeout(cacheTimer.current);
    cacheTimer.current = setTimeout(() => {
      try {
        const previo = leerCache();
        const hilos = [...hilosRef.current.entries()].filter(([, h]) => !h.cargando).slice(-15);
        const l = listaRef.current;
        const c: CacheLocal = { convs: l?.convs ?? previo?.convs ?? [], pends: l?.pends ?? previo?.pends ?? [], modo: l?.modo ?? previo?.modo ?? "copiloto", hilos };
        localStorage.setItem(CACHE_KEY, JSON.stringify(c));
      } catch { /* lleno o en modo privado: sin copia */ }
    }, 1500);
  }, []);
  const enVuelo = useRef(new Set<string>());
  const selRef = useRef<string | null>(null);
  const [ficha, setFicha] = useState<Partial<Record<CampoFicha, string>>>({}); const fichaBase = useRef<Partial<Record<CampoFicha, string>>>({}); const [fichaSucia, setFichaSucia] = useState(false);
  const [verFicha, setVerFicha] = useState(false);
  const [tic, setTic] = useState(0);
  const [lotes, setLotes] = useState<Lote[]>([]); const [cots, setCots] = useState<Cot[]>([]);
  const [texto, setTexto] = useState(""); const [ocupado, setOcupado] = useState(false); const [aviso, setAviso] = useState("");
  const [filtro, setFiltro] = useState("");
  // Folio de cotización (TA3A6T): se busca en el servidor, porque la cotización
  // puede no ser la última del chat o el chat puede no estar en la lista cargada.
  const [cotHallada, setCotHallada] = useState<{ q: string; resultados: { id: string; canal_id: string | null; nombre: string | null; total: number | null; pagada: boolean; aviso_transferencia: boolean; tel_envio: string | null; existe_chat: boolean }[] } | null>(null);
  const finRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!sb) { setRevisando(false); return; }
    sb.auth.getSession().then(({ data }) => setToken(data.session?.access_token ?? null)).catch(() => {}).finally(() => setRevisando(false));
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setToken(s?.access_token ?? null));
    return () => sub.subscription.unsubscribe();
  }, [sb]);

  const api = useCallback(async (q: string, extra = "") => {
    if (!token) throw new Error("Sin sesión todavía"); // con la sesión lista se vuelve a pedir solo
    const r = await fetch(`/api/bot/panel?q=${q}${extra}`, { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
    if (r.status === 401) { setToken(null); throw new Error("Sesión expirada"); }
    return r.json();
  }, [token]);
  const accion = useCallback(async (body: Record<string, unknown>) => {
    setOcupado(true); setAviso("");
    try {
      const r = await fetch(`/api/bot/panel`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
      return d;
    } catch (e) { setAviso("❌ " + (e as Error).message); return null; } finally { setOcupado(false); }
  }, [token]);

  // Velocidad (28-oct-2026): la marca dice si algo cambió; sin cambios el servidor no manda la lista.
  const marcaRef = useRef("");
  const listaJsonRef = useRef("");
  const firmaRef = useRef<Record<string, string>>({});
  const cargarLista = useCallback(async (forzar = false): Promise<Set<string> | null> => {
    if (!token) return null;
    try {
      const d = await api("conversaciones", `&dias=${dias}${!forzar && marcaRef.current ? `&marca=${encodeURIComponent(marcaRef.current)}` : ""}`);
      if (d.sinCambios) return new Set<string>();
      marcaRef.current = d.marca || "";
      if (d.kpis) setKpis(d.kpis);
      const lista: Conv[] = d.conversaciones || [];
      // Qué chats cambiaron (para recargar el abierto solo si es uno de ellos).
      const cambiados = new Set<string>();
      const firmas: Record<string, string> = {};
      for (const c of lista) {
        const f = `${c.ultimo_cliente_en}|${c.ultimo_bot_en}|${c.estado}|${c.etapa}|${c.cotizacion_id}`;
        firmas[c.canal_id] = f;
        if (firmaRef.current[c.canal_id] !== f) cambiados.add(c.canal_id);
      }
      firmaRef.current = firmas;
      const json = JSON.stringify(lista);
      if (json !== listaJsonRef.current) { listaJsonRef.current = json; setConvs(lista); }
      setPends(d.pendientes || []); setModo(d.modo || "copiloto");
      if (cambiados.size) guardarCache(lista, d.pendientes || [], d.modo || "copiloto");
      // ¿Qué clientas escribieron desde la última vuelta? → sonido + notificación del navegador.
      const actual: Record<string, string> = {};
      for (const c of lista) if (c.ultimo_cliente_en) actual[c.canal_id] = c.ultimo_cliente_en;
      const previo = previoRef.current;
      previoRef.current = actual;
      if (previo) {
        const nuevos = lista.filter((c) => c.ultimo_cliente_en && c.ultimo_cliente_en > (previo[c.canal_id] || ""));
        if (nuevos.length) {
          sonar();
          if (!pushRef.current && typeof Notification !== "undefined" && Notification.permission === "granted") {
            for (const c of nuevos.slice(0, 3)) {
              try {
                const n = new Notification(`${c.estado === "escalada" ? "🔴 En tu control · " : "💬 "}${c.nombre || c.telefono || "Clienta"}`, { body: c.estado === "escalada" ? "Te escribió y está esperando que le contestes" : "Mensaje nuevo", tag: c.canal_id });
                n.onclick = () => { window.focus(); setTab("chats"); setSel(c.canal_id); };
              } catch { /* iOS sin PWA: sin notificación del sistema */ }
            }
          }
        }
      }
      return cambiados;
    } catch { /* se reintenta en el siguiente ciclo */ return null; }
  }, [api, token, guardarCache, dias]);
  const cargarHilo = useCallback(async (canal: string) => {
    enVuelo.current.add(canal);
    try {
      const h: HiloT = await api("mensajes", `&canal=${encodeURIComponent(canal)}`);
      hilosRef.current.delete(canal);
      hilosRef.current.set(canal, h); // al final = el más reciente (la copia local guarda los últimos 15)
      guardarCache();
      if (selRef.current === canal) setHilo(h);
    } catch { /* idem */ } finally { enVuelo.current.delete(canal); }
  }, [api, guardarCache]);
  const borrarMsg = useCallback(async (extId: string) => {
    const canal = selRef.current;
    if (!canal || !window.confirm("¿Borrar este mensaje del chat de la clienta?")) return;
    const d = await accion({ accion: "borrar", canalId: canal, extId });
    if (d?.ok) cargarHilo(canal);
  }, [accion, cargarHilo]);
  /** Precarga un chat (al pasar el mouse o tocarlo) para que abra al instante. */
  const precargar = useCallback((canal: string) => { if (!hilosRef.current.has(canal) && !enVuelo.current.has(canal)) cargarHilo(canal); }, [cargarHilo]);
  const cargarLotes = useCallback(async () => { try { setLotes((await api("lotes")).lotes || []); } catch { /* idem */ } }, [api]);
  const cargarCots = useCallback(async () => { try { setCots((await api("cotizaciones")).cotizaciones || []); } catch { /* idem */ } }, [api]);
  const cargarClientas = useCallback(async () => { try { setClientas((await api("clientes")).clientes || []); } catch { /* idem */ } }, [api]);
  const cargarConfig = useCallback(async () => { try { const d = await api("config"); if (!d.error) setConfig(d); } catch { /* idem */ } }, [api]);

  // Lo último que viste se pinta YA (la lista y los chats que tenías abiertos), sin esperar a que la sesión se renueve,
  // y luego se refresca. Solo si en este navegador hay sesión guardada.
  const hidratado = useRef(false);
  useEffect(() => {
    if (hidratado.current) return;
    if (!token) { try { if (!localStorage.getItem("panel-bot-auth")) return; } catch { return; } }
    hidratado.current = true;
    const c = leerCache();
    if (!c) return;
    if (c.convs.length) setConvs((ya) => (ya.length ? ya : c.convs));
    setPends((ya) => (ya.length ? ya : c.pends));
    setModo(c.modo);
    for (const [k, h] of c.hilos) if (!hilosRef.current.has(k)) hilosRef.current.set(k, h);
  }, [token]);
  // Carga inicial (una vez por sesión, no en cada cambio de chat como antes).
  useEffect(() => {
    if (!token) return;
    cargarLista(); cargarConfig();
    // Lotes y cotizaciones no salen en Chats ni en el Embudo: se adelantan cuando lo demás ya cargó.
    const t = setTimeout(() => { cargarLotes(); cargarCots(); }, 3000);
    return () => clearTimeout(t);
  }, [token, cargarLista, cargarLotes, cargarCots, cargarConfig]);
  // Al cambiar de chat se cierran el mensaje de reactivar y el selector de plantillas.
  useEffect(() => { setReactivarTxt(null); setPlantillaSel(null); setProg(null); }, [sel]);
  // ¿Hay panel nuevo? Cada 5 min (y al volver a la pestaña) se compara la versión; si cambió, se recarga
  // sola cuando no estás escribiendo, o te avisa.
  const [panelNuevo, setPanelNuevo] = useState(false);
  useEffect(() => {
    if (!token) return;
    const revisar = async () => {
      if (document.hidden) return;
      try {
        const d = await api("version");
        if (d.version && process.env.PANEL_VERSION && d.version !== process.env.PANEL_VERSION) {
          const escribiendo = document.activeElement instanceof HTMLTextAreaElement || document.activeElement instanceof HTMLInputElement;
          let reciente = false;
          try { reciente = Date.now() - Number(sessionStorage.getItem("pb-recarga") || 0) < 10 * 60_000; } catch { reciente = true; }
          if (!escribiendo && !reciente) {
            try { sessionStorage.setItem("pb-recarga", String(Date.now())); } catch { /* sin storage */ }
            window.location.reload();
          } else setPanelNuevo(true);
        }
      } catch { /* sin red: se reintenta */ }
    };
    revisar();
    const t = setInterval(revisar, 5 * 60_000);
    document.addEventListener("visibilitychange", revisar);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", revisar); };
  }, [token, api]);
  // Refresco cada 10 s, solo con la pestaña a la vista; al volver a ella, refresca de inmediato.
  useEffect(() => {
    if (!token) return;
    let n = 0;
    const vuelta = async (forzar = false) => {
      if (document.hidden) return;
      n++;
      const completo = forzar || n % 6 === 0; // una vez por minuto, todo
      const cambiados = await cargarLista(completo);
      const s = selRef.current;
      if (s && (completo || cambiados?.has(s))) cargarHilo(s);
    };
    const t = setInterval(() => vuelta(), 10000);
    const alVolver = () => vuelta(true);
    document.addEventListener("visibilitychange", alVolver);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", alVolver); };
  }, [token, cargarLista, cargarHilo]);
  // Al cambiar de chat: se pinta al instante con lo guardado (o con lo que ya dice la lista) y se trae lo fresco.
  useEffect(() => {
    selRef.current = sel;
    if (!sel) return;
    const ya = hilosRef.current.get(sel);
    const cv = convs.find((c) => c.canal_id === sel) || null;
    setHilo(ya || { mensajes: [], conversacion: cv, cotizacion: null, lote: null, cargando: true });
    cargarHilo(sel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, cargarHilo]);
  // Al tener la lista por primera vez, se precargan los chats que más probablemente vas a abrir.
  const precargados = useRef(false);
  useEffect(() => {
    if (!token || precargados.current || !convs.length) return;
    precargados.current = true;
    convs.filter((c) => sinResponderDesde(c) != null || c.estado === "escalada").concat(convs).slice(0, 4).forEach((c) => precargar(c.canal_id));
  }, [token, convs, precargar]);
  useEffect(() => {
    const v = leerVisto();
    setVisto(v);
    setAvisosOn(typeof Notification !== "undefined" && Notification.permission === "granted");
    void pushActivo().then((v) => { pushRef.current = v; });
  }, []);
  // Al tocar un aviso push se abre /panel-bot#c=<canal>: se va directo a ese chat.
  useEffect(() => {
    const abrir = () => {
      const m = /^#c=(.+)$/.exec(window.location.hash);
      if (!m) return;
      setTab("chats"); setSel(decodeURIComponent(m[1]));
      history.replaceState(null, "", window.location.pathname + window.location.search);
    };
    abrir();
    window.addEventListener("hashchange", abrir);
    return () => window.removeEventListener("hashchange", abrir);
  }, []);
  useEffect(() => {
    // Primera vez en este dispositivo: lo que ya existía no cuenta como "sin leer".
    if (!convs.length) return;
    const v = leerVisto();
    if (!Object.keys(v).length) {
      const todo: Record<string, string> = {};
      for (const c of convs) if (c.ultimo_cliente_en) todo[c.canal_id] = c.ultimo_cliente_en;
      guardarVisto(todo); setVisto(todo);
    }
  }, [convs]);
  // El chat abierto se marca como visto cada vez que se recarga.
  useEffect(() => {
    if (!sel || !hilo?.conversacion?.ultimo_cliente_en) return;
    const v = { ...leerVisto(), [sel]: hilo.conversacion.ultimo_cliente_en };
    guardarVisto(v); setVisto(v);
  }, [sel, hilo?.conversacion?.ultimo_cliente_en]);
  const sinLeer = useCallback((c: Conv) => Boolean(c.ultimo_cliente_en && c.ultimo_cliente_en > (visto[c.canal_id] || "") && c.canal_id !== sel), [visto, sel]);
  const nSinLeer = convs.filter(sinLeer).length;
  const nSinResp = convs.filter((c) => sinResponderDesde(c) != null).length;
  useEffect(() => { document.title = (nSinResp ? `🔔${nSinResp} ` : "") + (nSinLeer ? `(${nSinLeer}) ` : "") + "Panel del bot · The Makeup"; }, [nSinLeer, nSinResp]);
  // Ficha y notas de la clienta abierta. Mientras no la estés editando, se refresca con lo que el bot vaya guardando.
  useEffect(() => {
    if (!sel || hilo?.conversacion?.canal_id !== sel || hilo.cargando) return;
    const nueva = notasCanal !== sel;
    if (nueva) { setNotas(hilo.clienta?.notas || ""); setNotasCanal(sel); setFichaSucia(false); }
    if (nueva || !fichaSucia) {
      const f = hilo.clienta || null; const cv = hilo.conversacion;
      const base = Object.fromEntries(CAMPOS.map(([k]) => [k, String((f?.[k] ?? (k === "nombre" ? cv?.nombre : k === "telefono" ? cv?.telefono?.slice(-10) : "")) || "")]));
      fichaBase.current = base; setFicha(base);
    }
  }, [sel, hilo, notasCanal, fichaSucia]);
  // Los "hace X min" y la ventana de 24 h se recalculan solos.
  useEffect(() => { const t = setInterval(() => setTic((n) => n + 1), 30_000); return () => clearInterval(t); }, []);
  useEffect(() => { finRef.current?.scrollIntoView({ block: "end" }); }, [hilo?.mensajes.length, sel]);

  async function entrar(e: React.FormEvent) {
    e.preventDefault(); setErrLogin("");
    if (!sb) return setErrLogin("Falta configuración de Supabase.");
    const { error } = await sb.auth.signInWithPassword({ email, password: pass });
    if (error) setErrLogin("Correo o contraseña incorrectos.");
  }
  async function enviar() {
    if (!sel || !texto.trim() || ocupado) return;
    const canal = sel, txt = texto.trim();
    const temp: Msg = { id: -Date.now(), direccion: "out", tipo: "text", texto: txt, media: { autor: "enviando…" }, por: "alan", creado: new Date().toISOString() };
    setTexto("");
    setHilo((h) => (h && h.conversacion?.canal_id === canal ? { ...h, mensajes: [...h.mensajes, temp] } : h));
    const d = await accion({ accion: "enviar", canalId: canal, texto: txt });
    if (!d?.ok) {
      setTexto(txt);
      setHilo((h) => (h ? { ...h, mensajes: h.mensajes.filter((m) => m.id !== temp.id) } : h));
      return;
    }
    cargarHilo(canal); cargarLista();
  }
  async function saludar() {
    if (!sel || ocupado) return;
    const canal = sel;
    if (!window.confirm("¿Mandar este saludo por WhatsApp?\n\n¡Hola! ¿Cómo estás? Soy María, de The Makeup 😊 ¿Te podemos ayudar en algo?")) return;
    const d = await accion({ accion: "saludo", canalId: canal });
    if (!d?.ok) return;
    setAviso("👋 Saludo enviado");
    cargarHilo(canal); cargarLista();
  }
  async function subirFotoLote(f: File): Promise<string> {
    const fd = new FormData();
    fd.append("archivo", await achicarFoto(f), "lote.jpg");
    const r = await fetch("/api/bot/panel", { method: "POST", headers: { authorization: `Bearer ${token}` }, body: fd });
    const d = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
    if (!r.ok || !d.url) throw new Error(d.error || `No se pudo subir la foto (${r.status})`);
    return d.url;
  }
  async function crearLote(datos: Record<string, unknown>): Promise<boolean> {
    const d = await accion({ accion: "lote-nuevo", ...datos });
    if (!d?.ok) return false;
    setAviso(`✅ Lote ${d.lote?.id ?? ""} cargado: el bot ya lo puede ofrecer`);
    await cargarLotes();
    return true;
  }
  async function adjuntar(f: File | undefined) {
    if (!sel || !f) return;
    setOcupado(true); setAviso("");
    try {
      // Las fotos del iPhone pesan 3-8 MB (y pueden venir en HEIC): Vercel rechaza más de 4.5 MB con una
      // respuesta que no es JSON y Safari lo mostraba como "The string did not match the expected pattern".
      // Se achica en el navegador a 1600 px en JPEG antes de subir.
      // Los PDF (guías) van tal cual; Vercel corta arriba de 4.5 MB.
      const esPdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
      if (esPdf && f.size > 4 * 1024 * 1024) throw new Error("El PDF pesa más de 4 MB");
      const fd = new FormData();
      if (esPdf) fd.append("archivo", f, f.name);
      else fd.append("archivo", await achicarFoto(f), "foto.jpg");
      const r = await fetch("/api/bot/panel", { method: "POST", headers: { authorization: `Bearer ${token}` }, body: fd });
      const txt = await r.text();
      let d: { ok?: boolean; url?: string; error?: string } = {};
      try { d = JSON.parse(txt); } catch { throw new Error(r.status === 413 ? "La foto pesa demasiado" : `El servidor respondió ${r.status}`); }
      if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
      const e = await accion(esPdf ? { accion: "enviar", canalId: sel, docUrl: d.url, docNombre: f.name, texto: texto.trim() } : { accion: "enviar", canalId: sel, fotoUrl: d.url, texto: texto.trim() });
      if (e?.ok) { setTexto(""); await cargarHilo(sel); await cargarLista(); }
    } catch (e) { setAviso("❌ " + (e as Error).message); } finally { setOcupado(false); if (fileRef.current) fileRef.current.value = ""; }
  }
  async function estado(canal: string, est: string) { if (await accion({ accion: "estado", canalId: canal, estado: est })) { await cargarLista(); if (sel === canal) await cargarHilo(canal); } }
  async function pendiente(id: number, acc: "ok" | "no" | "editar") {
    let txt: string | null = null;
    if (acc === "editar") { txt = window.prompt("Texto que se manda en lugar del propuesto:"); if (!txt) return; }
    await accion({ accion: "pendiente", id, op: acc, texto: txt });
    await cargarLista(); if (sel) await cargarHilo(sel);
  }
  async function activarAvisos() {
    desbloquearAudio();
    if (typeof Notification !== "undefined" && Notification.permission !== "granted") {
      try { await Notification.requestPermission(); } catch { /* Safari viejo */ }
    }
    setAvisosOn(true);
    sonar();
  }
  async function guardarFicha() {
    if (!sel) return;
    // Solo lo que cambiaste: si el bot guardó otro dato mientras editabas, no se pisa.
    const datos = Object.fromEntries(CAMPOS.map(([k]) => k).filter((k) => (ficha[k] || "") !== (fichaBase.current[k] || "")).map((k) => [k, ficha[k] || ""]));
    if (!Object.keys(datos).length) { setFichaSucia(false); return; }
    const d = await accion({ accion: "cliente", canalId: sel, telefonoConv: hilo?.conversacion?.telefono, datos });
    if (d?.ok) { setFichaSucia(false); setAviso("✅ Datos de la clienta guardados (el bot ya los ve)"); await cargarHilo(sel); }
  }
  function copiarDireccion() {
    const f = ficha;
    const txt = [f.nombre, [f.calle, f.numero].filter(Boolean).join(" "), f.colonia && `Col. ${f.colonia}`, [f.cp && `C.P. ${f.cp}`, f.municipio, f.estado].filter(Boolean).join(", "), f.referencias && `Referencias: ${f.referencias}`, f.telefono && `Tel. ${f.telefono}`].filter(Boolean).join("\n");
    navigator.clipboard?.writeText(txt).then(() => setAviso("📋 Dirección copiada"), () => setAviso("❌ No se pudo copiar"));
  }
  async function atendida(canal: string) {
    if (await accion({ accion: "atendida", canalId: canal })) { await cargarLista(); if (sel === canal) await cargarHilo(canal); }
  }
  /** Acción sobre el chat abierto que cambia algo en el bot: avisa, recarga el hilo y la lista. */
  async function accionChat(canal: string, body: Record<string, unknown>, ok: string) {
    const d = await accion({ canalId: canal, ...body });
    if (d?.ok) { setAviso(ok + (d.mensaje && d.mensaje !== ok ? ` · ${d.mensaje}` : "")); await cargarLista(); if (selRef.current === canal) await cargarHilo(canal); }
    return d;
  }
  async function plantillaSugerida(canal: string, s: PlantillaSug, op: "mandar" | "descartar") {
    const nom = NOMBRE_PLANTILLA[s.clave] || s.clave;
    if (op === "mandar" && !window.confirm(`¿Mandar la plantilla «${nom}» por WhatsApp?\n\n${s.texto}`)) return;
    await accionChat(canal, { accion: "plantilla-sugerida", clave: s.clave, op }, op === "mandar" ? `📨 ${nom} enviada` : `🗑 ${nom} descartada`);
  }
  async function resuelto(canal: string) {
    const r = window.prompt("¿Qué decidió el equipo? (opcional)\n\nSi lo escribes, el bot se lo dice a la clienta y cumple lo que le prometió. Vacío = solo se marca resuelto.", "");
    if (r == null) return;
    await accionChat(canal, { accion: "resuelto", respuesta: r.trim() || null }, "✅ Tema resuelto");
  }
  /* ---------- Bloque 2: temas, indicaciones, retomar, programados, avisos ---------- */
  async function resolverTema(canal: string, t: Tema) {
    const r = window.prompt(`Tema: ${t.motivo}\n${t.resumen.slice(0, 300)}\n\n¿Qué decidió el equipo? (opcional)\nSi lo escribes, el bot se lo dice a la clienta. Vacío = solo se marca resuelto.`, "");
    if (r == null) return;
    await accionChat(canal, { accion: "resuelto", temaId: t.id, respuesta: r.trim() || null }, "✅ Tema resuelto");
  }
  async function indicar(canal: string, actual?: string) {
    const r = window.prompt("🧭 Indicarle al bot\n\nEl bot la sigue en sus siguientes respuestas con esta clienta (14 días o hasta que la quites). No le escribe nada ahora.\nEj.: «Ofrécele el lote L-120 a $1,800; ya lo acordó con Mar».", actual || "");
    if (r == null || !r.trim()) return;
    await accionChat(canal, { accion: "indicar", texto: r.trim() }, "🧭 Indicación guardada");
  }
  async function quitarIndicacion(canal: string) {
    if (!window.confirm("¿Quitar la indicación? El bot deja de seguirla.")) return;
    await accionChat(canal, { accion: "indicar", texto: "" }, "🧭 Indicación quitada");
  }
  async function retomar(canal: string) {
    const r = window.prompt("▶️ Retomar con indicación\n\nEl chat vuelve al bot, se cierran los temas abiertos y el bot le escribe YA cumpliendo esto (si la ventana de 24 h está abierta). ¿Qué debe hacer el bot?", "");
    if (r == null || !r.trim()) return;
    await accionChat(canal, { accion: "retomar", texto: r.trim() }, "▶️ Vuelve al bot");
  }
  async function programar(canal: string) {
    if (!prog) return;
    const en = Date.parse(prog.en);
    if (!Number.isFinite(en) || en < Date.now() - 60_000) { setAviso("❌ Elige una fecha futura"); return; }
    if (!prog.texto.trim()) { setAviso("❌ Escribe el mensaje o la indicación"); return; }
    const body = prog.tipo === "texto" ? { textos: [prog.texto.trim()] } : { indicacion: prog.texto.trim() };
    const d = await accionChat(canal, { accion: "programar", en: new Date(en).toISOString(), ...body }, "⏰ Mensaje programado");
    if (d?.ok) setProg(null);
  }
  async function cancelarProgramado(canal: string, id: string) {
    if (!window.confirm("¿Cancelar este mensaje programado?")) return;
    await accionChat(canal, { accion: "programado-cancelar", id }, "⏰ Programado cancelado");
  }
  async function permitirAvisos(canal: string) {
    if (!window.confirm("Esta clienta pidió no recibir mensajes. ¿Volver a permitir seguimientos, recompra y recordatorios automáticos?\n\nHazlo solo si ella lo pidió.")) return;
    await accionChat(canal, { accion: "no-molestar" }, "🔔 Avisos permitidos");
  }
  async function reactivar(canal: string) {
    const d = await accion({ accion: "reactivar", canalId: canal });
    if (d?.texto) { setReactivarTxt(d.texto); setAviso(""); }
  }
  async function mandarReactivar(canal: string) {
    if (!reactivarTxt?.trim()) return;
    if (!window.confirm("¿Mandar este mensaje? La conversación pasa a tu control.")) return;
    const d = await accionChat(canal, { accion: "reactivar", texto: reactivarTxt.trim(), enviar: true }, "⏰ Mensaje enviado");
    if (d?.ok) setReactivarTxt(null);
  }
  async function reiniciar(canal: string) {
    if (!window.confirm("¿Reiniciar esta conversación?\n\nEl bot la atiende de cero: olvida la cotización, el lote y lo anotado y ya no lee los mensajes anteriores (siguen aquí para el equipo). No borra cotizaciones del sitio.")) return;
    await accionChat(canal, { accion: "reiniciar" }, "🗑 Conversación reiniciada");
  }
  async function ignorar(canal: string, quitar: boolean) {
    if (!quitar && !window.confirm("¿Ignorar esta conversación (spam)?\n\nEl bot deja de contestarle, se quitan sus propuestas y ya no llegan avisos ni seguimientos de este chat. Se puede quitar después.")) return;
    await accionChat(canal, { accion: "ignorar", op: quitar ? "quitar" : "ignorar" }, quitar ? "✅ Ya no se ignora" : "🚫 Conversación ignorada");
  }
  async function borrarPrueba(canal: string) {
    if (!window.confirm("¿Borrar esta conversación de PRUEBA por completo?\n\nSe borran sus mensajes, propuestas y cotizaciones del bot. No se puede deshacer.")) return;
    const d = await accion({ accion: "borrar-prueba", canalId: canal });
    if (d?.ok) { setAviso("🗑 Conversación de prueba borrada"); hilosRef.current.delete(canal); setSel(null); await cargarLista(true); }
  }
  async function ponerEtiqueta(canal: string, id: string) {
    const cv = convs.find((c) => c.canal_id === canal) || hilo?.conversacion;
    const ya = cv?.etiquetas || [];
    const nuevas = ya.includes(id) ? ya.filter((x) => x !== id) : [...ya, id];
    const d = await accion({ accion: "etiquetas", canalId: canal, etiquetas: nuevas });
    if (d?.ok) {
      setConvs((l) => l.map((c) => (c.canal_id === canal ? { ...c, etiquetas: nuevas } : c)));
      setHilo((h) => (h && h.conversacion?.canal_id === canal ? { ...h, conversacion: { ...h.conversacion, etiquetas: nuevas } } : h));
      cargarLista(true);
    }
  }
  async function abrirPlantillas() {
    setPlantillaSel({ nombre: "", params: [] });
    if (plantillasMeta) return;
    const d = await accion({ accion: "plantillas" });
    if (d?.plantillas) setPlantillasMeta(d.plantillas);
  }
  async function mandarPlantilla(canal: string) {
    const p = plantillasMeta?.find((x) => x.nombre === plantillaSel?.nombre);
    if (!p || !plantillaSel) return;
    const params = Array.from({ length: p.variables }, (_, i) => (plantillaSel.params[i] || "").trim());
    if (params.some((x) => !x)) { setAviso("❌ Llena todas las variables de la plantilla"); return; }
    const texto = p.cuerpo.replace(/\{\{(\d+)\}\}/g, (m, n) => params[Number(n) - 1] ?? m);
    if (!window.confirm(`¿Mandar la plantilla «${p.nombre}» por WhatsApp? Meta la cobra.\n\n${texto}`)) return;
    const d = await accionChat(canal, { accion: "plantilla", nombre: p.nombre, params }, "📨 Plantilla enviada");
    if (d?.ok) setPlantillaSel(null);
  }
  async function guardarNotas() {
    if (!sel) return;
    const d = await accion({ accion: "nota", canalId: sel, telefono: hilo?.conversacion?.telefono, nombre: hilo?.conversacion?.nombre, notas });
    if (d?.ok) setAviso("✅ Notas guardadas");
  }
  // (23-nov-2026) Confirmar / rechazar pago y confirmar apartado desde el panel:
  // mismo camino que los botones de Telegram (registra en el sitio, le avisa a
  // la clienta y devuelve la conversación al bot).
  async function pagoAccion(cotId: string, op: "confirmar" | "rechazar" | "apartado", canalId: string, total?: number | null) {
    const preg = op === "confirmar"
      ? `¿Ya revisaste en el banco que llegó el pago de la ${cotId}${total ? ` por ${fmx(total)}` : ""}?\n\nSe registra la venta, sale en Despacho y se le avisa a la clienta.`
      : op === "rechazar"
      ? `¿Rechazar el comprobante de la ${cotId}? Se le pide a la clienta que lo mande de nuevo.`
      : `¿Confirmar el APARTADO de la ${cotId}? El lote queda apartado 5 días.`;
    if (!window.confirm(preg)) return;
    const f = (hilo?.clienta || {}) as Record<string, unknown>;
    const datos: Record<string, string> = {};
    for (const k of ["nombre", "telefono", "email", "calle", "numero", "colonia", "referencias"]) { const v = String(f[k] ?? "").trim(); if (v) datos[k] = v; }
    if (!datos.telefono && hilo?.conversacion?.telefono) datos.telefono = String(hilo.conversacion.telefono);
    const d = await accion({ accion: "pago", op, cotId, canalId, datos });
    if (d?.ok) {
      setAviso("✅ " + (d.texto || "Listo"));
      if (sel) await cargarHilo(sel);
      await cargarLista();
      if (tab === "cots") { try { const r = await api("cotizaciones"); setCots(r.cotizaciones || []); } catch { /* */ } }
    } else if (d?.faltan?.length) {
      window.alert(`No se pudo registrar: faltan datos de envío (${d.faltan.join(", ")}).\n\nLlénalos en la Ficha de la clienta, guarda, y vuelve a confirmar.`);
    }
  }
  async function loteAccion(id: string, acc: string, extra: Record<string, unknown> = {}) {
    if (acc === "vendido" && !window.confirm(`¿Marcar ${id} como vendido?`)) return;
    if (acc === "quitar" && !window.confirm(`¿Retirar ${id} de la venta?`)) return;
    if (await accion({ accion: "lote", id, op: acc, ...extra })) await cargarLotes();
  }

  useEffect(() => {
    const f = filtro.trim().toUpperCase();
    // Folio: 4 a 8 letras/números con al menos una letra (un teléfono no entra).
    if (!token || !/^[A-Z0-9]{4,8}$/.test(f) || !/[A-Z]/.test(f)) { setCotHallada(null); return; }
    const t = setTimeout(() => {
      api("buscar-cot", `&id=${encodeURIComponent(f)}`).then((d) => setCotHallada({ q: f, resultados: d?.resultados || [] })).catch(() => {});
    }, 350);
    return () => clearTimeout(t);
  }, [filtro, token, api]);

  const lista = useMemo(() => {
    const f = filtro.trim().toLowerCase();
    return convs
      .filter((c) => !f || (c.nombre ?? "").toLowerCase().includes(f) || (c.telefono ?? "").includes(f) || c.canal_id.includes(f) || (c.cotizacion_id ?? "").toLowerCase().includes(f) || (c.lote_id ?? "").toLowerCase().includes(f))
      .filter((c) => canalVer === "todos" || c.canal_id.startsWith(canalVer + ":"))
      .filter((c) => !filtroEtiqueta || (c.etiquetas || []).includes(filtroEtiqueta))
      .filter((c) => filtroEtapa === "todas" ? true : filtroEtapa === "sin responder" ? sinResponderDesde(c) != null : filtroEtapa === "sin leer" ? sinLeer(c) : filtroEtapa === "plantilla por mandar" ? Boolean(c.plantillas_pendientes?.length) : c.etapa === filtroEtapa);
  }, [convs, filtro, filtroEtapa, sinLeer, canalVer, filtroEtiqueta]);
  const etiquetasCat = config?.etiquetas ?? [];
  const etiquetaDe = (id: string) => etiquetasCat.find((e) => e.id === id);
  const rapidas = config?.respuestas_rapidas ?? RAPIDAS;
  const conteo = (f: (typeof FILTROS)[number]) => f === "todas" ? convs.length : f === "sin responder" ? nSinResp : f === "sin leer" ? nSinLeer : f === "plantilla por mandar" ? convs.filter((c) => c.plantillas_pendientes?.length).length : convs.filter((c) => c.etapa === f).length;
  // Embudo: mismas conversaciones, con búsqueda, canal y "solo sin responder".
  const tablero = useMemo(() => {
    const f = filtro.trim().toLowerCase();
    const vis = convs
      .filter((c) => !f || (c.nombre ?? "").toLowerCase().includes(f) || (c.telefono ?? "").includes(f) || (c.cotizacion_id ?? "").toLowerCase().includes(f) || (c.lote_id ?? "").toLowerCase().includes(f))
      .filter((c) => canalVer === "todos" || c.canal_id.startsWith(canalVer + ":"))
      .filter((c) => !soloSinResp || sinResponderDesde(c) != null);
    return ORDEN_EMBUDO.map((k) => {
      const items = vis.filter((c) => (c.etapa || "contacto") === k);
      const suma = items.reduce((s, c) => s + (k === "compro" ? (c.monto && c.pagada ? c.monto : c.total_compras || 0) : c.monto || 0), 0);
      return { k, items, suma };
    });
  }, [convs, filtro, canalVer, soloSinResp]);
  // Clientes: segmentos, orden y búsqueda.
  const clientesVis = useMemo(() => {
    const f = filtro.trim().toLowerCase();
    const l = clientas
      .filter((c) => !f || (c.nombre ?? "").toLowerCase().includes(f) || c.telefono.includes(f) || (c.ciudad ?? "").toLowerCase().includes(f))
      .filter((c) => segVer === "todos" || segmento(c).k === segVer || (segVer === "compradoras" && c.compras > 0));
    const v = (c: Clienta) => ordenCli === "total" ? c.total : ordenCli === "compras" ? c.compras : ordenCli === "ultima" ? c.ultima || 0 : Date.parse(c.ultimo_contacto || "") || 0;
    return [...l].sort((a, b) => v(b) - v(a));
  }, [clientas, filtro, segVer, ordenCli]);
  const pendsDe = (canal: string) => pends.filter((p) => p.canal_id === canal);
  // La lista se dibuja solo cuando algo suyo cambia: antes se rehacía completa con cada letra que escribías.
  const filas = useMemo(() => tab !== "chats" ? null : lista.slice(0, limiteLista).map((c) => {
      const et = ETAPAS[c.etapa || "contacto"] || ETAPAS.contacto;
      const nuevo = sinLeer(c);
      const sr = sinResponderDesde(c);
      const qv = quedaVentana(c);
      return (
        <button key={c.canal_id} className={"pb-conv" + (sel === c.canal_id ? " sel" : "") + (c.estado !== "bot" ? " " + c.estado : "") + (nuevo ? " nuevo" : "") + (sr != null ? " sinresp" : "")} style={{ borderLeftColor: c.estado === "escalada" ? "#e0a000" : et.c }} onClick={() => setSel(c.canal_id)} onMouseEnter={() => precargar(c.canal_id)} onTouchStart={() => precargar(c.canal_id)}>
          <div className="l1">{nuevo && <span className="punto" />}{canalIcono(c.canal_id)} <b>{c.nombre || "Sin nombre"}</b> {sr != null && <span className="campanita" title="Te escribió y nadie le ha contestado">🔔 {duracion(sr)}</span>}<span className="hace">{hace(c.ultimo_cliente_en)}</span></div>
          <div className="l2">
            <span className="etq" style={{ background: et.c }}>{et.t}</span>
            {c.estado === "escalada" && <span className="etq" style={{ background: "#e0a000" }}>EN TU CONTROL</span>}
            {Boolean(c.plantillas_pendientes?.length) && <span className="etq" style={{ background: "#7c3aed" }} title="Toca mandarle una plantilla: ábrelo y dale Mandar o descártala">📨 {c.plantillas_pendientes!.length === 1 ? "plantilla" : `${c.plantillas_pendientes!.length} plantillas`}</span>}
            {c.aviso_abierto && <span className="etq" style={{ background: "#b45309" }} title="El bot avisó al equipo y sigue atendiendo">🔔 {c.aviso_abierto}</span>}
            {c.estado === "pausada" && <span className="etq" style={{ background: "#6b7280" }}>pausada</span>}
            {(c.compras ?? 0) > 0 && <span className="etq" style={{ background: "#16a34a" }}>🛍 {c.compras} · {fmx(c.total_compras)}</span>}
            {(c.etiquetas || []).map((id) => { const t = etiquetaDe(id); return t ? <span key={id} className="etq" style={{ background: t.color }}>{t.nombre}</span> : null; })}
            {" "}{c.telefono || c.canal_id}{c.cotizacion_id ? ` · ${c.cotizacion_id}` : ""}{c.lote_id ? ` · ${c.lote_id}` : ""}
            {pendsDe(c.canal_id).length ? ` · ⏳ ${pendsDe(c.canal_id).length} por aprobar` : ""}
            {qv != null && qv > 0 && qv < 6 * 3600_000 && (c.etapa === "cotizada" || c.etapa === "apartada" || c.estado === "escalada") ? <span className="etq" style={{ background: "#b45309" }}>⏳ ventana cierra en {duracion(qv)}</span> : null}
          </div>
        </button>
      );
    }),
    // tic: los «hace X min» se recalculan cada 30 s
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tab, lista, limiteLista, sel, sinLeer, pends, config, precargar, tic]);
  const qvSel = quedaVentana(hilo?.conversacion);
  const cerradaSel = qvSel != null && qvSel <= 0;

  if (!token && revisando && !convs.length) {
    return (
      <main className="pb">
        <div className="pb-esqueleto" role="status" aria-label="Cargando"><span /><span /><span /><span /></div>
        <style jsx global>{estilos}</style>
      </main>
    );
  }
  if (!token && !revisando) {
    return (
      <main className="pb-login">
        <form onSubmit={entrar} className="pb-card">
          <h1>Panel del bot</h1>
          <p>Entra con tu usuario del panel de inventario.</p>
          <input type="email" placeholder="Correo" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <input type="password" placeholder="Contraseña" value={pass} onChange={(e) => setPass(e.target.value)} required />
          {errLogin && <div className="pb-err">{errLogin}</div>}
          <button type="submit">Entrar</button>
        </form>
        <style jsx global>{estilos}</style>
      </main>
    );
  }

  return (
    <main className="pb">
      <header className="pb-top">
        <strong>Bot vendedor</strong>
        <nav>
          <button className={tab === "embudo" ? "on" : ""} onClick={() => setTab("embudo")}>Embudo{kpis && kpis.sin_atender + kpis.por_confirmar ? <span className="pb-badge">{kpis.sin_atender + kpis.por_confirmar}</span> : null}</button>
          <button className={tab === "chats" ? "on" : ""} onClick={() => setTab("chats")}>Chats{nSinLeer ? <span className="pb-badge">{nSinLeer}</span> : null}{pends.length ? ` · ${pends.length} por aprobar` : ""}</button>
          <button className={tab === "clientas" ? "on" : ""} onClick={() => { setTab("clientas"); cargarClientas(); }}>Clientes</button>
          <button className={tab === "lotes" ? "on" : ""} onClick={() => { setTab("lotes"); cargarLotes(); }}>Lotes</button>
          <button className={tab === "cots" ? "on" : ""} onClick={() => { setTab("cots"); cargarCots(); }}>Cotizaciones</button>
          <button className={tab === "ajustes" ? "on" : ""} onClick={() => { setTab("ajustes"); cargarConfig(); }}>⚙️ Ajustes</button>
          <button onClick={() => setOpinion({})} title="Genera el link para pedirle su opinión a una clienta">⭐ Link de opinión</button>
        </nav>
        <span className="pb-modo">
          <button className={"campana" + (nSinResp ? " alerta" : "")} title={nSinResp ? `${nSinResp} conversación(es) esperando respuesta` : "Nadie está esperando respuesta"}
            onClick={() => { if (!avisosOn) activarAvisos(); setTab("chats"); setFiltroEtapa(nSinResp ? "sin responder" : "todas"); if (window.innerWidth < 760) setSel(null); }}>
            🔔{nSinResp ? <span className="pb-badge">{nSinResp}</span> : null}
          </button>
          {!avisosOn && <button className="avisos" onClick={activarAvisos} title="Activar sonido y avisos">🔈<span className="txt-largo"> Activar avisos</span></button>}
          <span className="solo-ancho">modo <b>{modo}</b></span>
          <button className="solo-ancho" onClick={async () => { const n = modo === "auto" ? "copiloto" : "auto"; if (await accion({ accion: "modo", modo: n })) setModo(n); }}>cambiar</button>
          <button className="solo-ancho" onClick={() => { borrarCache(); sb?.auth.signOut({ scope: "local" }); }}>salir</button>
          <details className="pb-menu solo-movil">
            <summary>⋯</summary>
            <div>
              <span>modo <b>{modo}</b></span>
              <button onClick={async () => { const n = modo === "auto" ? "copiloto" : "auto"; if (await accion({ accion: "modo", modo: n })) setModo(n); }}>cambiar a {modo === "auto" ? "copiloto" : "auto"}</button>
              <button onClick={() => { borrarCache(); sb?.auth.signOut({ scope: "local" }); }}>salir</button>
            </div>
          </details>
        </span>
      </header>
      {opinion && <LinkOpinion nombre={opinion.nombre} compra={opinion.compra} cerrar={cerrarOpinion} />}
      {panelNuevo && <div className="pb-aviso">Hay una versión nueva del panel. <button onClick={() => window.location.reload()}>Recargar</button></div>}
      {aviso && <div className="pb-aviso">{aviso}</div>}

      {tab === "chats" && (
        <section className={"pb-chats" + (sel ? " con-hilo" : "")}>
          <aside className="pb-lista">
            <input placeholder="Buscar nombre, teléfono o folio de cotización" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
            {cotHallada && cotHallada.q === filtro.trim().toUpperCase() && (
              <div className="pb-cot-hallada">
                {cotHallada.resultados.length === 0 && <small>No hay ninguna cotización con el folio {cotHallada.q}.</small>}
                {cotHallada.resultados.map((r) => (
                  <button key={r.id} disabled={!r.canal_id} onClick={() => { if (!r.canal_id) return; setFiltroEtapa("todas"); setSel(r.canal_id); }}>
                    <b>🧾 {r.id}</b> {r.total != null ? fmx(r.total) : ""} · {r.pagada ? "pagada" : r.aviso_transferencia ? "dice que ya transfirió" : "sin pagar"}
                    <br />{r.canal_id ? <>Abrir chat de <b>{r.nombre || r.canal_id}</b> {canalIcono(r.canal_id)}</> : <>Sin chat del bot{r.nombre ? ` · ${r.nombre}` : ""}{r.tel_envio ? ` · tel. ${r.tel_envio}` : ""}</>}
                  </button>
                ))}
              </div>
            )}
            {etiquetasCat.length > 0 && (
              <select className="pb-sel-etq" value={filtroEtiqueta} onChange={(e) => setFiltroEtiqueta(e.target.value)} title="Filtrar por etiqueta">
                <option value="">Etiqueta: todas</option>
                {etiquetasCat.map((e) => <option key={e.id} value={e.id}>{e.nombre} ({convs.filter((c) => (c.etiquetas || []).includes(e.id)).length})</option>)}
              </select>
            )}
            <div className="pb-filtros">
              {FILTROS.map((f) => {
                const n = conteo(f);
                if (!n && f !== "todas" && f !== filtroEtapa) return null;
                const col = ETAPAS[f]?.c;
                return <button key={f} title={ETAPAS[f]?.ayuda} className={"chip" + (filtroEtapa === f ? " on" : "")} style={col ? { borderColor: col, ...(filtroEtapa === f ? { background: col, color: "#fff" } : { color: col }) } : undefined} onClick={() => setFiltroEtapa(f)}>{ETAPAS[f]?.t || f} {n}</button>;
              })}
            </div>
            {filas}
            {lista.length > limiteLista && <button className="pb-mas-lista" onClick={() => setLimiteLista((x) => x + 100)}>Mostrar {Math.min(100, lista.length - limiteLista)} más ({lista.length - limiteLista} restantes)</button>}
            {!lista.length && <p className="pb-vacio">Sin conversaciones todavía.</p>}
          </aside>
          <div className="pb-hilo">
            {!sel && <p className="pb-vacio">Elige una conversación.</p>}
            {sel && hilo && (() => {
              const cv = hilo.conversacion;
              const sr = sinResponderDesde(cv);
              const qv = quedaVentana(cv);
              const cerrada = qv != null && qv <= 0;
              const ESTADOS: Record<string, { t: string; c: string }> = { bot: { t: "🟢 Atiende el bot", c: "#16a34a" }, escalada: { t: "🙋 En control del equipo", c: "#e0a000" }, pausada: { t: "⏸ Pausada: nadie contesta", c: "#6b7280" } };
              const est = ESTADOS[cv?.estado || "bot"] || ESTADOS.bot;
              let diaPrevio = "";
              return (
                <>
                  <div className="pb-hilo-top">
                    <button className="volver" onClick={() => setSel(null)}>←</button>
                    <div>
                      <b>{cv?.nombre || "Sin nombre"}</b> <small>{cv?.telefono || sel}</small>
                      <div className="sub">
                        <span className="etq" style={{ background: est.c }}>{est.t}</span>
                        {qv != null && <span className={"etq" + (cerrada || qv < 6 * 3600_000 ? " alerta" : " suave")}>{cerrada ? "Ventana de 24 h cerrada" : `Ventana abierta hasta las ${new Date(Date.now() + qv).toLocaleTimeString("es-MX", { timeZone: "America/Mexico_City", hour: "2-digit", minute: "2-digit" })} (quedan ${duracion(qv)})`}</span>}
                        {hilo.cotizacion ? <> · cot <a href={`/cotizacion/${String(hilo.cotizacion.id)}`} target="_blank">{String(hilo.cotizacion.id)}</a> {fmx(Number(hilo.cotizacion.total))} · {estadoCot(hilo.cotizacion as Cot["sitio"])}</> : null}
                        {hilo.lote ? <> · lote <b>{hilo.lote.id}</b> ({hilo.lote.estado})</> : null}
                      </div>
                    </div>
                    <div className="acciones">
                      {cv?.estado !== "escalada" && <button onClick={() => estado(sel, "escalada")} title="El bot se calla; tú contestas">🙋 Tomar control</button>}
                      {cv?.estado === "escalada" && <button onClick={() => { if (window.confirm("¿Devolver al bot?\n\nEl bot leyó todo lo que pasó mientras lo llevabas (lo que escribió la clienta, lo que le dijiste y lo que hiciste) y contesta en unos minutos solo lo que quedó pendiente. Si le prometiste algo que el bot no sabe (fotos, tonos), mejor contesta tú.")) estado(sel, "bot"); }} title="El bot vuelve con todo el contexto y contesta lo que quedó pendiente">🤖 Devolver al bot</button>}
                      {cv?.estado === "pausada" && <button onClick={() => { if (window.confirm("¿Reanudar el bot en esta conversación?\n\nContesta lo que la clienta dejó pendiente mientras estuvo pausada, con todo el contexto.")) estado(sel, "bot"); }} title="El bot vuelve a contestar">▶️ Reanudar</button>}
                      {temasAbiertos(cv).length > 0 && <button onClick={() => resuelto(sel)} title={temasAbiertos(cv).length > 1 ? "Cierra TODOS los temas abiertos (abajo puedes cerrar uno por uno)" : "Lo que el bot le avisó al equipo ya quedó: el bot lo cumple con la clienta"}>✅ Resuelto{temasAbiertos(cv).length > 1 ? ` (${temasAbiertos(cv).length})` : ""}</button>}
                      <button className="ver-ficha" onClick={() => setVerFicha(true)}>👤 Ficha</button>
                      <details className="pb-mas">
                        <summary>Más ▾</summary>
                        <div>
                          {cv?.estado !== "pausada" && <button onClick={() => estado(sel, "pausada")} title="Nadie le contesta; el bot sigue leyendo para retomar con contexto">⏸ Pausar</button>}
                          <button onClick={() => atendida(sel)} title="Ya no necesita respuesta (p. ej. un «gracias»): quita la campana">👌 Atendida</button>
                          <button onClick={() => indicar(sel, ((cv?.resumen ?? {}) as ResumenB2).indicacion?.texto)} title="Una instrucción que el bot sigue en sus siguientes respuestas con esta clienta">🧭 Indicarle al bot</button>
                          {cv?.estado !== "bot" && <button onClick={() => retomar(sel)} title="Devuelve el chat al bot con una instrucción y el bot le escribe ya cumpliéndola">▶️ Retomar con indicación</button>}
                          <button onClick={() => setProg({ en: localInput(Date.now() + 3600_000), texto: "", tipo: "texto" })} title="El bot lo manda a la hora que elijas (con plantilla si la ventana ya cerró)">⏰ Programar mensaje</button>
                          {noMolestar(cv) && <button onClick={() => permitirAvisos(sel)} title="Pidió no recibir mensajes: vuelve a permitir seguimientos y avisos">🔔 Permitir avisos</button>}
                          <button onClick={() => accionChat(sel, { accion: "seguimiento" }, "📨 Seguimiento pedido")} title="El bot le escribe ya para retomar la cotización (solo si la atiende el bot)">📨 Seguimiento ahora</button>
                          {!cerrada && <button onClick={() => reactivar(sel)} title="El bot sugiere un mensaje corto para reabrir la plática; lo editas y lo mandas tú">⏰ Reactivar</button>}
                          <button onClick={() => reiniciar(sel)} title="El bot empieza de cero con esta clienta (no borra mensajes)">🗑 Reiniciar</button>
                          {esIgnorada(cv)
                            ? <button onClick={() => ignorar(sel, true)} title="Vuelve a atenderla el bot">✅ Quitar ignorar</button>
                            : <button className="peligro" onClick={() => ignorar(sel, false)} title="Spam: el bot no le contesta y no hay avisos ni seguimientos">🚫 Ignorar (spam)</button>}
                          {((cv?.etiquetas || []).includes("prueba") || sel.startsWith("tg:")) && <button className="peligro" onClick={() => borrarPrueba(sel)} title="Borra por completo una conversación de prueba">🗑 Borrar prueba</button>}
                        </div>
                      </details>
                    </div>
                  </div>
                  {/* Todas las bandas van en UN contenedor: la cuadrícula del hilo espera una sola fila aquí. */}
                  <div className="pb-bandas">
                    {sr != null && (
                      <div className="pb-banda">
                        🔔 Te escribió hace <b>{duracion(sr)}</b> y nadie le ha contestado{cv?.estado === "bot" ? " (el bot no respondió: revisa o tómala)" : ""}.
                        <button onClick={() => atendida(sel)}>👌 No necesita respuesta</button>
                      </div>
                    )}
                    {cv?.estado === "pausada" && <div className="pb-banda gris">⏸ Pausada: nadie le contesta, pero el bot sigue leyendo (guarda comprobantes y datos). Al reanudar contesta con todo el contexto.</div>}
                    {cv?.estado === "escalada" && <div className="pb-banda gris">🙋 En control del equipo: el bot no escribe, pero lee todo para retomar cuando lo devuelvas.</div>}
                    {noMolestar(cv) && (
                      <div className="pb-banda gris">
                        🔕 Pidió no recibir mensajes{((cv?.resumen ?? {}) as ResumenB2).optOutCita ? <> («{String(((cv?.resumen ?? {}) as ResumenB2).optOutCita).slice(0, 80)}»)</> : null}: no le sale nada automático. Si escribe, se le contesta normal.
                        <button onClick={() => permitirAvisos(sel)}>🔔 Permitir avisos</button>
                      </div>
                    )}
                    {(((cv?.resumen ?? {}) as ResumenB2).plantillasSugeridas || []).length > 0 && (
                      <div className="pb-banda b2-temas">
                        <b>📨 Plantillas por mandar (ya no salen solas):</b>
                        {(((cv?.resumen ?? {}) as ResumenB2).plantillasSugeridas || []).map((s) => (
                          <span key={s.clave} className="b2-tema" title={s.texto}>
                            {NOMBRE_PLANTILLA[s.clave] || s.clave} · {fechaB2(s.en)}{s.texto ? ` · ${s.texto.slice(0, 90)}` : ""}
                            <button disabled={ocupado} onClick={() => plantillaSugerida(sel, s, "mandar")} title="Manda esta plantilla de WhatsApp a la clienta">📨 Mandar</button>
                            <button disabled={ocupado} onClick={() => plantillaSugerida(sel, s, "descartar")} title="Ya no aplica: se quita y no se vuelve a sugerir">🗑</button>
                          </span>
                        ))}
                      </div>
                    )}
                    {((cv?.resumen ?? {}) as ResumenB2).cita?.estado === "por-elegir" && temasAbiertos(cv).some((t) => t.motivo === "llamada") && (
                      <ElegirCita key={`${sel}${((cv?.resumen ?? {}) as ResumenB2).cita?.pedida ?? ""}`} canalId={sel} tipo={((cv?.resumen ?? {}) as ResumenB2).cita!.tipo} pedir={accion}
                        elegir={(codigo) => accionChat(sel, { accion: "cita", codigo }, "📞 Listo")} />
                    )}
                    <CitaAgendada cita={((cv?.resumen ?? {}) as ResumenB2).cita} />
                    {temasAbiertos(cv).length > 0 && (
                      <div className="pb-banda b2-temas">
                        <b>Temas para el equipo ({temasAbiertos(cv).length}):</b>
                        {temasAbiertos(cv).map((t) => (
                          <span key={t.id} className="b2-tema" title={t.resumen}>
                            {t.motivo}{t.vence ? ` · prometido ${fechaB2(t.vence)}` : ""} · {t.resumen.slice(0, 90)}
                            <button onClick={() => resolverTema(sel, t)} title="Marcar resuelto solo este tema">✅</button>
                          </span>
                        ))}
                      </div>
                    )}
                    {((cv?.resumen ?? {}) as ResumenB2).indicacion?.texto && (
                      <div className="pb-banda b2-ind">
                        🧭 Indicación al bot ({((cv?.resumen ?? {}) as ResumenB2).indicacion!.por}, {fechaB2(((cv?.resumen ?? {}) as ResumenB2).indicacion!.en)}): <i>{((cv?.resumen ?? {}) as ResumenB2).indicacion!.texto.slice(0, 220)}</i>
                        <button onClick={() => indicar(sel, ((cv?.resumen ?? {}) as ResumenB2).indicacion?.texto)}>✏️</button>
                        <button onClick={() => quitarIndicacion(sel)}>✖ Quitar</button>
                      </div>
                    )}
                    {(hilo.programados || []).filter((p) => p.estado === "pendiente" || p.estado === "fallo").map((p) => (
                      <div key={p.id} className="pb-banda gris">
                        ⏰ {p.estado === "pendiente" ? "Programado" : "No salió"} para el {fechaB2(p.en)} ({p.usuario}): <i>{(p.textos[0] || `indicación: ${p.indicacion || ""}`).slice(0, 140)}</i>{p.nota ? ` · ${p.nota}` : ""}
                        {p.estado === "pendiente" && <button onClick={() => cancelarProgramado(sel, p.id)}>✖ Cancelar</button>}
                      </div>
                    ))}
                    {prog && (
                      <div className="pb-banda gris b2-prog">
                        <b>⏰ Programar</b>
                        <input type="datetime-local" value={prog.en} onChange={(e) => setProg({ ...prog, en: e.target.value })} />
                        <select value={prog.tipo} onChange={(e) => setProg({ ...prog, tipo: e.target.value as "texto" | "indicacion" })}>
                          <option value="texto">Mensaje tal cual</option>
                          <option value="indicacion">Indicación (el bot escribe)</option>
                        </select>
                        <textarea rows={2} value={prog.texto} placeholder={prog.tipo === "texto" ? "Lo que le llega a la clienta, a tu nombre" : "Qué debe hacer el bot a esa hora"} onChange={(e) => setProg({ ...prog, texto: e.target.value })} />
                        <button onClick={() => programar(sel)} disabled={ocupado}>Guardar</button>
                        <button onClick={() => setProg(null)}>Cancelar</button>
                        <small>Sale de 9 a 21 h. Si la ventana de 24 h ya cerró, sale la plantilla «retomar» y el texto se lo dice el bot cuando conteste.</small>
                      </div>
                    )}
                  </div>
                  <div className="pb-msgs" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); adjuntar(e.dataTransfer.files?.[0]); }}>
                    {hilo.cargando && !hilo.mensajes.length && <p className="pb-vacio">Cargando mensajes…</p>}
                    {hilo.mensajes.map((m) => {
                      const dia = diaDe(m.creado);
                      const cab = dia !== diaPrevio ? dia : "";
                      diaPrevio = dia;
                      return <Mensaje key={m.id} m={m} dia={cab} nombre={cv?.nombre || "clienta"}
                        borrable={Boolean(m.direccion === "out" && m.ext_id && sel?.startsWith("tg:") && Date.now() - Date.parse(m.creado) < 47 * 3600_000 && m.texto !== "[mensaje borrado]")} borrar={borrarMsg} />;
                    })}
                    {pendsDe(sel).map((p) => (
                      <div key={"p" + p.id} className="pb-msg pend">
                        <div className="tag">⏳ Propuesta del bot por aprobar{p.adjunto ? ` (con fotos del ${p.adjunto.lote_id})` : ""}</div>
                        <div className="txt">{p.texto}</div>
                        <div className="btns">
                          <button disabled={ocupado} onClick={() => pendiente(p.id, "ok")}>✅ Aprobar</button>
                          <button disabled={ocupado} onClick={() => pendiente(p.id, "editar")}>✏️ Editar</button>
                          <button disabled={ocupado} onClick={() => pendiente(p.id, "no")}>🗑 Descartar</button>
                        </div>
                      </div>
                    ))}
                    <div ref={finRef} />
                  </div>
                  {cerrada ? (
                    <div className="pb-cerrada">
                      ⏳ La ventana de 24 h de WhatsApp está cerrada{cv?.ultimo_cliente_en ? ` (escribió por última vez el ${hora(cv.ultimo_cliente_en)})` : ""}. WhatsApp solo deja mandar plantillas aprobadas:
                      solo los avisos de pago confirmado y de guía salen solos; las demás plantillas se mandan con botón. En cuanto la clienta vuelva a escribir, se abre otra vez.
                      <div style={{ marginTop: 8, display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <button disabled={ocupado} title="Manda la plantilla de saludo a esta clienta" onClick={saludar}>👋 Mandar saludo</button>
                        {sel.startsWith("wa:") && <button disabled={ocupado} title="Elegir otra plantilla aprobada por Meta" onClick={abrirPlantillas}>📨 Mandar plantilla</button>}
                      </div>
                      {plantillaSel && (
                        <div className="pb-plantilla">
                          {!plantillasMeta && <p className="nota">Cargando las plantillas aprobadas en Meta…</p>}
                          {plantillasMeta && (() => {
                            const p = plantillasMeta.find((x) => x.nombre === plantillaSel.nombre);
                            const nombre1 = (cv?.nombre || "").trim().split(/\s+/)[0] || "";
                            return (
                              <>
                                <select value={plantillaSel.nombre} onChange={(e) => { const n = plantillasMeta.find((x) => x.nombre === e.target.value); setPlantillaSel({ nombre: e.target.value, params: n ? Array.from({ length: n.variables }, (_, i) => (i === 0 ? nombre1 : "")) : [] }); }}>
                                  <option value="">Elige una plantilla aprobada…</option>
                                  {plantillasMeta.map((x) => <option key={x.nombre} value={x.nombre}>{x.nombre} · {x.categoria === "UTILITY" ? "servicio" : "marketing"}</option>)}
                                </select>
                                {p && <div className="cuerpo">{p.cuerpo}</div>}
                                {p && Array.from({ length: p.variables }, (_, i) => (
                                  <label key={i}><span>{`{{${i + 1}}}`}{i === 0 ? " (normalmente su nombre)" : ""}</span>
                                    <input value={plantillaSel.params[i] || ""} onChange={(e) => setPlantillaSel((x) => { if (!x) return x; const params = [...x.params]; params[i] = e.target.value; return { ...x, params }; })} />
                                  </label>
                                ))}
                                <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                                  <button disabled={ocupado || !p} onClick={() => mandarPlantilla(sel)}>Mandar</button>
                                  <button onClick={() => setPlantillaSel(null)}>Cancelar</button>
                                </div>
                              </>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="pb-caja">
                      {reactivarTxt != null && (
                        <div className="pb-reactivar">
                          <small>⏰ Mensaje para reactivar (edítalo si quieres; al mandarlo pasa a tu control)</small>
                          <textarea rows={3} value={reactivarTxt} onChange={(e) => setReactivarTxt(e.target.value)} />
                          <div style={{ display: "flex", gap: 6 }}>
                            <button disabled={ocupado || !reactivarTxt.trim()} onClick={() => mandarReactivar(sel)}>Mandar</button>
                            <button onClick={() => setReactivarTxt(null)}>Cancelar</button>
                          </div>
                        </div>
                      )}
                      <div className="pb-rapidas">
                        {rapidas.map((r, i) => <button key={i} className="chip" title={r.x} onClick={() => setTexto((t) => (t.trim() ? t.trimEnd() + "\n" : "") + r.x)}>{r.t}</button>)}
                      </div>
                      <div className="pb-escribir">
                        <input ref={fileRef} type="file" accept="image/*,application/pdf,.pdf" hidden onChange={(e) => adjuntar(e.target.files?.[0])} />
                        <button className="clip" title="Adjuntar foto (se manda con el texto como pie)" disabled={ocupado} onClick={() => fileRef.current?.click()}>📎</button>
                        <textarea placeholder="Escribir a la clienta (Ctrl+Enter manda; la conversación pasa a tu control). Puedes pegar o arrastrar una foto o un PDF aquí." value={texto} onChange={(e) => setTexto(e.target.value)} rows={2}
                          onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); enviar(); } }}
                          onPaste={(e) => { const f = Array.from(e.clipboardData.files || []).find((x) => x.type.startsWith("image/") || x.type === "application/pdf"); if (f) { e.preventDefault(); adjuntar(f); } }}
                          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); adjuntar(e.dataTransfer.files?.[0]); }} />
                        <button disabled={ocupado || !texto.trim()} onClick={enviar}>{ocupado ? "Enviando…" : "Enviar"}</button>
                      </div>
                      <small className="pb-quien">{cv?.estado === "bot" ? "El bot está atendiendo; si le escribes, la conversación pasa a tu control y el bot se calla." : cv?.estado === "escalada" ? "En control del equipo: el bot no contesta." : "Pausada: el bot no contesta."}</small>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
          {sel && hilo && hilo.cargando && <aside className={"pb-lado" + (verFicha ? " ver" : "")}><p className="nota">Cargando ficha…</p></aside>}
          {sel && hilo && !hilo.cargando && (
            <aside className={"pb-lado" + (verFicha ? " ver" : "")} aria-label="Ficha de la clienta">
              <div className="pb-lado-top"><h3>Clienta</h3><button className="cerrar" onClick={() => setVerFicha(false)}>✕</button></div>
              <div className="pb-campos">
                {CAMPOS.map(([k, etiqueta]) => (
                  <label key={k} className={k === "referencias" || k === "calle" || k === "nombre" ? "ancho" : ""}>
                    <span>{etiqueta}</span>
                    <input value={ficha[k] || ""} inputMode={k === "cp" || k === "telefono" ? "numeric" : undefined} onChange={(e) => { setFicha((f) => ({ ...f, [k]: e.target.value })); setFichaSucia(true); }} />
                  </label>
                ))}
              </div>
              <div className="btns">
                <button className="primario" disabled={ocupado || !fichaSucia} onClick={guardarFicha}>{fichaSucia ? "Guardar datos" : "Guardado"}</button>
                <button onClick={copiarDireccion}>📋 Copiar dirección</button>
                {fichaSucia && <button onClick={() => { setFichaSucia(false); }}>Descartar cambios</button>}
              </div>
              <p className="nota">El bot llena estos datos cuando la clienta los da y usa lo que guardes aquí para cotizar y enviar.</p>

              <div className="bloque">
                <h4>Contacto</h4>
                <div className="kv"><span>{sel.startsWith("wa:") ? "WhatsApp" : "Telegram"}</span><b>{hilo.conversacion?.telefono || sel}</b></div>
                <div className="kv"><span>Etapa</span><b>{ETAPAS[convs.find((c) => c.canal_id === sel)?.etapa || "contacto"]?.t}</b></div>
                {hilo.conversacion?.creada && <div className="kv"><span>Primer contacto</span><b>{hora(hilo.conversacion.creada)}</b></div>}
                {hilo.conversacion?.origen && <div className="kv"><span>Origen</span><b>{hilo.conversacion.origen}</b></div>}
                {hilo.lote && <div className="kv"><span>Lote</span><b>{hilo.lote.id} · {hilo.lote.estado}{hilo.lote.apartado_hasta ? ` hasta ${hora(hilo.lote.apartado_hasta)}` : ""}</b></div>}
              </div>

              <div className="bloque">
                <h4>Cotizaciones</h4>
                {!hilo.cotizaciones?.length && <p className="nota">El bot todavía no le cotiza.</p>}
                {hilo.cotizaciones?.map((q) => {
                  const link = q.link || `https://www.themakeup.com.mx/cotizacion/${q.id}`;
                  return (
                    <div key={q.id} className={"cot" + (q.sitio?.pagada ? " pagada" : "")}>
                      <div className="kv"><b><a href={link} target="_blank">{q.id}</a></b><b>{fmx(q.sitio?.total ?? q.total)}</b></div>
                      <small>{hora(q.creada)} · {estadoCot(q.sitio)}{q.lote_id ? ` · ${q.lote_id}` : ""} · seguimientos {q.seguimientos}/3</small>
                      <div className="btns">
                        <a className="btn" href={link} target="_blank">Ver</a>
                        {!q.sitio?.pagada && !q.cerrada && <button className="primario" disabled={ocupado} onClick={() => pagoAccion(q.id, "confirmar", sel || "", q.sitio?.total ?? q.total)}>✅ Confirmar pago</button>}
                        {!q.sitio?.pagada && q.sitio?.transferencia_aviso_en ? <button disabled={ocupado} onClick={() => pagoAccion(q.id, "rechazar", sel || "")}>❌ Rechazar</button> : null}
                        {!q.sitio?.pagada && q.sitio?.apartado_pago_id === "AVISO-SPEI" && !Number(q.sitio?.apartado_monto) ? <button disabled={ocupado} onClick={() => pagoAccion(q.id, "apartado", sel || "")}>🔒 Confirmar apartado</button> : null}
                        {!q.sitio?.pagada && !cerradaSel && <button disabled={ocupado} onClick={async () => { if (!window.confirm(`¿Mandarle el link de la ${q.id}? La conversación pasa a tu control.`)) return; const d = await accion({ accion: "enviar", canalId: sel, texto: `Te dejo tu cotización para que la revises y pagues cuando gustes: ${link}` }); if (d?.ok) { await cargarHilo(sel); await cargarLista(); } }}>Mandar link</button>}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="bloque">
                <h4>Compras {hilo.compras ? `· ${hilo.compras.n} · ${fmx(hilo.compras.total)}` : ""}</h4>
                {!hilo.compras && <p className="nota">Sin compras registradas con este teléfono.</p>}
                {hilo.compras?.detalle.map((d, i) => <div key={i} className="compra">{new Date(d.fecha).toLocaleDateString("es-MX", { timeZone: "America/Mexico_City", day: "numeric", month: "short", year: "2-digit" })} · {fmx(d.total)} · {d.que}{d.mano ? <b> · 🤝 en mano: {d.mano}</b> : null}</div>)}
                <button onClick={() => setOpinion({ nombre: nombreOpinion(ficha.nombre || hilo.conversacion?.nombre), compra: compraOpinion(hilo.compras?.detalle) })}>⭐ Link de opinión</button>
              </div>

              <div className="bloque">
                <h4>Etiquetas</h4>
                {config && !config.etiquetas_listas && <p className="nota">⚠️ Para guardar etiquetas falta correr <code>sql/02-panel-etiquetas.sql</code> (repo del bot) en Supabase.</p>}
                <div className="pb-etiq">
                  {etiquetasCat.map((t) => { const on = (hilo.conversacion?.etiquetas || []).includes(t.id); return <button key={t.id} className={on ? "on" : ""} disabled={ocupado} style={on ? { background: t.color, borderColor: t.color, color: "#fff" } : { borderColor: t.color, color: t.color }} onClick={() => ponerEtiqueta(sel, t.id)}>{t.nombre}</button>; })}
                </div>
                <p className="nota">Para filtrar la lista. Las editas en ⚙️ Ajustes. Con «🧪 Prueba» se puede borrar el chat (Más ▾).</p>
              </div>

              <div className="bloque">
                <h4>Notas internas</h4>
                <p className="nota">Solo para el equipo: el bot no las lee ni se las dice a la clienta.</p>
                <textarea rows={4} placeholder="Ej.: vende en tianguis los sábados, prefiere transferencia, recompra cada mes" value={notas} onChange={(e) => setNotas(e.target.value)} />
                <button disabled={ocupado} onClick={guardarNotas}>Guardar nota</button>
              </div>
            </aside>
          )}
        </section>
      )}

      {tab === "embudo" && (
        <section className="pb-embudo">
          <AvisosCelular token={token ?? ""} alCambiar={alCambiarPush} />
          {kpis && (
            <div className="pb-kpis">
              <div><b>{kpis.conversaciones}</b><span>conversaciones</span></div>
              <div><b>{kpis.nuevas}</b><span>nuevas</span></div>
              <div><b>{kpis.cotizadas}</b><span>cotizadas · {kpis.conversaciones ? Math.round((kpis.cotizadas / kpis.conversaciones) * 100) : 0}%</span></div>
              <div><b>{kpis.pagadas}</b><span>pagaron · {kpis.cotizadas ? Math.round((kpis.pagadas / kpis.cotizadas) * 100) : 0}% de las cotizadas</span></div>
              <div><b>{fmx(kpis.ventas)}</b><span>{kpis.n_ventas} ventas en el sitio</span></div>
              <div><b>{fmx(kpis.ticket)}</b><span>ticket promedio</span></div>
              {kpis.sin_atender + kpis.por_confirmar > 0 && <div className="alerta"><b>{kpis.sin_atender + kpis.por_confirmar}</b><span>urgentes (sin atender / pago por confirmar)</span></div>}
            </div>
          )}
          <div className="pb-filtros-embudo">
            <input placeholder="Buscar nombre, teléfono, cotización o lote" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
            <select value={dias} onChange={(e) => setDias(Number(e.target.value))}>{PERIODOS.map(([d, t]) => <option key={d} value={d}>{t}</option>)}</select>
            <select value={canalVer} onChange={(e) => setCanalVer(e.target.value as "todos" | "wa" | "tg")}><option value="todos">WhatsApp y Telegram</option><option value="wa">Solo WhatsApp</option><option value="tg">Solo Telegram</option></select>
            <label className="chk"><input type="checkbox" checked={soloSinResp} onChange={(e) => setSoloSinResp(e.target.checked)} /> Solo sin responder</label>
          </div>
          <div className="pb-columnas">
            {tablero.map(({ k, items, suma }) => {
              const et = ETAPAS[k];
              return (
                <div key={k} className="pb-col" style={{ borderTopColor: et.c }}>
                  <div className="pb-col-top" title={et.ayuda}>
                    <b>{et.i} {et.t}</b>
                    <span>{items.length}{suma ? ` · ${fmx(suma)}` : ""}</span>
                  </div>
                  <div className="pb-col-items">
                    {items.slice(0, colAbiertas[k] ? items.length : 30).map((c) => {
                      const sr = sinResponderDesde(c);
                      return (
                        <button key={c.canal_id} className={"pb-card" + (sr != null ? " sinresp" : "")} onClick={() => { setTab("chats"); setSel(c.canal_id); }} onMouseEnter={() => precargar(c.canal_id)}>
                          <div className="l1"><span>{canalIcono(c.canal_id)}</span><b>{c.nombre || c.telefono || "Sin nombre"}</b><span className="hace">{hace(c.ultimo_cliente_en)}</span></div>
                          <div className="l2">
                            {c.monto ? <span className="monto">{fmx(c.monto)}</span> : null}
                            {c.cotizacion_id ? <span>{c.cotizacion_id}</span> : null}
                            {c.lote_id ? <span>{c.lote_id}</span> : null}
                            {c.apartado ? <span className="ap">apartado {fmx(c.apartado)}</span> : null}
                            {(c.compras ?? 0) > 0 ? <span className="cli">🛍 {c.compras}{(c.compras ?? 0) > 1 ? " compras" : " compra"}</span> : null}
                            {sr != null ? <span className="campanita">🔔 {duracion(sr)}</span> : null}
                          </div>
                          {c.aviso_abierto ? <div className="l3">🔔 Aviso al equipo: {c.aviso_abierto}</div> : null}
                          {k === "sin_atender" && c.motivo_escalacion ? <div className="l3">Motivo: {c.motivo_escalacion}</div> : null}
                        </button>
                      );
                    })}
                    {items.length > 30 && !colAbiertas[k] && <button className="pb-mas-lista" onClick={() => setColAbiertas((x) => ({ ...x, [k]: true }))}>Ver {items.length - 30} más</button>}
                    {!items.length && <p className="vacio">—</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {tab === "clientas" && (
        <section className="pb-cots pb-clientes">
          {(() => {
            const compradoras = clientas.filter((c) => c.compras > 0);
            const total = compradoras.reduce((s, c) => s + c.total, 0);
            const recurrentes = compradoras.filter((c) => c.compras >= 2).length;
            return (
              <div className="pb-kpis">
                <div><b>{compradoras.length}</b><span>clientas que compraron</span></div>
                <div><b>{recurrentes}</b><span>recurrentes · {compradoras.length ? Math.round((recurrentes / compradoras.length) * 100) : 0}%</span></div>
                <div><b>{fmx(total)}</b><span>vendido en total</span></div>
                <div><b>{fmx(compradoras.length ? total / compradoras.reduce((s, c) => s + c.compras, 0) : 0)}</b><span>ticket promedio</span></div>
                <div><b>{clientas.length - compradoras.length}</b><span>contactos sin compra</span></div>
              </div>
            );
          })()}
          <div className="pb-filtros-embudo">
            <input placeholder="Buscar nombre, teléfono o ciudad" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
            <select value={segVer} onChange={(e) => setSegVer(e.target.value)}>
              <option value="todos">Todas</option><option value="compradoras">Compraron</option><option value="vip">VIP (3+ compras o $10k+)</option>
              <option value="recurrente">Recurrentes</option><option value="una">1 compra</option><option value="inactiva">Inactivas (+45 días)</option><option value="sin_compra">Sin compra</option>
            </select>
            <select value={ordenCli} onChange={(e) => setOrdenCli(e.target.value as typeof ordenCli)}>
              <option value="total">Ordenar: más compraron ($)</option><option value="compras">Ordenar: más compras</option><option value="ultima">Ordenar: compra más reciente</option><option value="contacto">Ordenar: último contacto</option>
            </select>
            <button onClick={() => bajarCsv(`clientes-themakeup-${new Date().toISOString().slice(0, 10)}.csv`, [["Nombre", "Teléfono", "Ciudad", "Segmento", "Compras", "Total", "Ticket promedio", "Primera compra", "Última compra", "Último contacto", "Notas"], ...clientesVis.map((c) => [c.nombre || "", c.telefono, c.ciudad || "", segmento(c).t, c.compras, Math.round(c.total), c.compras ? Math.round(c.total / c.compras) : 0, fechaCorta(c.primera), fechaCorta(c.ultima), c.ultimo_contacto ? new Date(c.ultimo_contacto).toLocaleDateString("es-MX") : "", c.notas || ""])])}>⬇ Exportar CSV ({clientesVis.length})</button>
          </div>
          <table>
            <thead><tr><th>Clienta</th><th>Segmento</th><th>Compras</th><th>Total</th><th>Ticket</th><th>Última compra</th><th>Días sin comprar</th><th>Último contacto</th><th>Notas</th></tr></thead>
            <tbody>
              {clientesVis.map((c) => {
                const s = segmento(c);
                const diasSin = c.ultima ? Math.floor((Date.now() - c.ultima) / 86400000) : null;
                return (
                  <Fragment key={c.telefono}>
                    <tr className={abierta === c.telefono ? "abierta" : ""} onClick={() => setAbierta(abierta === c.telefono ? null : c.telefono)}>
                      <td><b>{c.nombre || "—"}</b><div className="sub">{c.telefono}{c.ciudad ? ` · ${c.ciudad}` : ""}</div></td>
                      <td><span className="etq" style={{ background: s.c }}>{s.t}</span></td>
                      <td>{c.compras || "—"}</td>
                      <td>{c.compras ? fmx(c.total) : "—"}</td>
                      <td>{c.compras ? fmx(c.total / c.compras) : "—"}</td>
                      <td>{fechaCorta(c.ultima)}</td>
                      <td>{diasSin ?? "—"}</td>
                      <td>{c.ultimo_contacto ? hace(c.ultimo_contacto) : "—"}</td>
                      <td style={{ maxWidth: 220 }}>{c.notas || ""}</td>
                    </tr>
                    {abierta === c.telefono && (
                      <tr className="ficha"><td colSpan={9}>
                        <div className="pb-ficha-cli">
                          <div>
                            <b>Compras</b>
                            {c.detalle?.length ? c.detalle.map((d, i) => <div key={i} className="compra">{fechaCorta(d.fecha)} · <b>{fmx(d.total)}</b> · {d.que}</div>) : <p className="nota">Sin compras registradas con este teléfono.</p>}
                            {c.primera ? <p className="nota">Clienta desde {fechaCorta(c.primera)}.</p> : null}
                          </div>
                          <div className="acc">
                            {c.canal_id && <button onClick={(e) => { e.stopPropagation(); setTab("chats"); setSel(c.canal_id); }}>💬 Abrir chat</button>}
                            <a className="btn" href={`https://wa.me/52${c.telefono}`} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>WhatsApp directo</a>
                            <button onClick={(e) => { e.stopPropagation(); setOpinion({ nombre: nombreOpinion(c.nombre), compra: compraOpinion(c.detalle) }); }}>⭐ Link de opinión</button>
                          </div>
                        </div>
                      </td></tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          {!clientas.length && <p className="pb-vacio">Cargando…</p>}
        </section>
      )}

      {tab === "lotes" && (
        <section className="pb-lotes">
          <NuevoLote subir={subirFotoLote} crear={crearLote} ocupado={ocupado} />
          {gruposDeLotes(lotes).map((g) => (
            <Fragment key={g.clave}>
              <h3 className={"pb-grupo" + (g.disponibles === 0 ? " falta" : "")}>{g.titulo} <small>{g.disponibles === null ? g.items.length : g.disponibles === 0 ? "0 disponibles · falta" : `${g.disponibles} disponible${g.disponibles === 1 ? "" : "s"}`}</small></h3>
              {g.items.map((l) => (
            <div key={l.id} className={"pb-lote " + l.estado}>
              {l.fotos?.[0]?.url ? <img src={l.fotos[0].url} alt={l.id} loading="lazy" /> : <div className="sinfoto">sin foto</div>}
              <div className="info">
                <b>{l.id}</b> · {l.piezas} pzas · {fmx(l.precio)} <span className={"est " + l.estado}>{l.estado}{l.estado === "vendido" && !l.salida_registrada ? " · SIN salida" : ""}</span>
                <div className="desc">{l.descripcion}</div>
                {l.apartado_para && <div className="desc">apartado para {l.apartado_para}{l.apartado_hasta ? ` hasta ${hora(l.apartado_hasta)}` : ""}</div>}
                {l.vendido_a && <div className="desc">vendido a {l.vendido_a}</div>}
                <div className="btns">
                  {l.estado !== "vendido" && <button onClick={() => loteAccion(l.id, "vendido")}>Vendido</button>}
                  {l.estado !== "disponible" && <button onClick={() => loteAccion(l.id, "libre")}>Disponible</button>}
                  {l.estado !== "retirado" && <button onClick={() => loteAccion(l.id, "quitar")}>Retirar</button>}
                  {l.estado === "vendido" && !l.salida_registrada && <button onClick={() => loteAccion(l.id, "salida")}>Salida registrada</button>}
                  <button onClick={() => { const p = window.prompt(`Precio nuevo para ${l.id}:`, String(l.precio)); if (p && Number(p) > 0) loteAccion(l.id, "editar", { precio: Number(p) }); }}>Precio</button>
                </div>
              </div>
            </div>
              ))}
            </Fragment>
          ))}
          {!lotes.length && <p className="pb-vacio">Sin lotes. Cárgalos aquí con «Agregar lote» o mándale la foto al bot por Telegram.</p>}
        </section>
      )}

      {tab === "cots" && (
        <section className="pb-cots">
          <table>
            <thead><tr><th>Código</th><th>Clienta</th><th>Total</th><th>Estado</th><th>Lote</th><th>Seg.</th><th>Creada</th><th>Pago</th></tr></thead>
            <tbody>
              {cots.map((c) => (
                <tr key={c.id} className={c.sitio?.pagada ? "pagada" : c.cerrada ? "cerrada" : ""}>
                  <td><a href={c.link || `/cotizacion/${c.id}`} target="_blank">{c.id}</a>
                    {/* Botón «💬 Chat» (Alan, 18-dic-2026): abre a la clienta en Chats; rojo si escribió y nadie le contesta. */}
                    {c.canal_id && (() => {
                      const cv = convs.find((x) => x.canal_id === c.canal_id);
                      const sr = sinResponderDesde(cv);
                      // En tu control (escalada) va en rojo aunque el bot haya contestado al último.
                      const esc = cv?.estado === "escalada";
                      return <button className={"chat-cot" + (sr != null || esc ? " espera" : "")} title={sr != null ? "Escribió y nadie le ha contestado" : esc ? "Está en tu control: te toca" : "Abrir su conversación"}
                        onClick={() => { setFiltroEtapa("todas"); setTab("chats"); setSel(c.canal_id); }}>💬 {sr != null ? `${esc ? "🔴 " : ""}${duracion(sr)}` : esc ? "🔴 Te toca" : "Chat"}</button>;
                    })()}
                  </td>
                  <td>{c.canal_id ? <button className="link" onClick={() => { setTab("chats"); setSel(c.canal_id); }}>{c.sitio?.cliente_nombre || c.canal_id}</button> : <span>{c.sitio?.cliente_nombre || "—"} <small>(página)</small></span>}</td>
                  <td>{fmx(c.sitio?.total ?? c.total)}</td>
                  <td>{estadoCot(c.sitio)}</td>
                  <td>{c.lote_id || "catálogo"}</td>
                  <td>{c.seguimientos}/3</td>
                  <td>{hora(c.creada)}</td>
                  <td>{!c.sitio?.pagada && <button disabled={ocupado} onClick={() => pagoAccion(c.id, "confirmar", c.canal_id || "", c.sitio?.total ?? c.total)}>✅ Confirmar pago</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!cots.length && <p className="pb-vacio">El bot aún no ha cotizado.</p>}
        </section>
      )}
      {tab === "ajustes" && (config ? <Ajustes config={config} accion={accion} recargar={cargarConfig} ocupado={ocupado} /> : <p className="pb-vacio">Cargando ajustes…</p>)}

      {/* Celular (17-dic-2026, Alan: "llevar los paneles desde el celular es un relajo"): barra fija abajo con las
          4 de diario + "Más". En la PC no se ve (@media en estilos): allá siguen las pestañas de arriba. */}
      <nav className="pb-abajo" aria-label="Secciones del panel">
        {([
          ["chats", "💬", "Chats", nSinLeer || 0, () => setTab("chats")],
          ["embudo", "📊", "Embudo", kpis ? kpis.sin_atender + kpis.por_confirmar : 0, () => setTab("embudo")],
          ["cots", "🧾", "Cotizaciones", 0, () => { setTab("cots"); cargarCots(); }],
          ["clientas", "👩", "Clientes", 0, () => { setTab("clientas"); cargarClientas(); }],
        ] as const).map(([id, ico, txt, n, ir]) => (
          <button key={id} type="button" className={"pb-abajo-tab" + (tab === id ? " on" : "")} onClick={() => { setMasMovil(false); ir(); }}>
            <span className="ico" aria-hidden>{ico}</span><span className="txt">{txt}</span>{n ? <span className="pb-badge">{n}</span> : null}
          </button>
        ))}
        <button type="button" className={"pb-abajo-tab" + (masMovil || tab === "lotes" || tab === "ajustes" ? " on" : "")} onClick={() => setMasMovil((v) => !v)} aria-expanded={masMovil}>
          <span className="ico" aria-hidden>☰</span><span className="txt">Más</span>
        </button>
      </nav>
      {masMovil && (
        <div className="pb-hoja-fondo" onClick={() => setMasMovil(false)}>
          <div className="pb-hoja" role="dialog" aria-label="Más secciones" onClick={(e) => e.stopPropagation()}>
            <div className="asa" aria-hidden />
            <AvisosCelular token={token ?? ""} compacto alCambiar={alCambiarPush} />
            <div className="rejilla">
              <button type="button" className={tab === "lotes" ? "on" : ""} onClick={() => { setMasMovil(false); setTab("lotes"); cargarLotes(); }}><span className="ico" aria-hidden>🎁</span>Lotes</button>
              <button type="button" className={tab === "ajustes" ? "on" : ""} onClick={() => { setMasMovil(false); setTab("ajustes"); cargarConfig(); }}><span className="ico" aria-hidden>⚙️</span>Ajustes</button>
              <button type="button" onClick={() => { setMasMovil(false); setOpinion({}); }}><span className="ico" aria-hidden>⭐</span>Link de opinión</button>
              {!avisosOn && <button type="button" onClick={() => { setMasMovil(false); activarAvisos(); }}><span className="ico" aria-hidden>🔈</span>Activar avisos</button>}
              <button type="button" onClick={() => { borrarCache(); sb?.auth.signOut({ scope: "local" }); }}><span className="ico" aria-hidden>🚪</span>Salir</button>
            </div>
            <p className="modo">El bot está en modo <b>{modo}</b>. Se cambia en el menú ⋯ de arriba.</p>
          </div>
        </div>
      )}
      <style jsx global>{estilos}</style>
    </main>
  );
}

/* ====================== Ajustes (modelo UVDTF) ====================== */

function Ajustes({ config, accion, recargar, ocupado }: { config: Config; accion: (b: Record<string, unknown>) => Promise<Record<string, unknown> | null>; recargar: () => Promise<void>; ocupado: boolean }) {
  const [estilo, setEstilo] = useState(config.estilo.instrucciones);
  const [rapidas, setRapidas] = useState<Rapida[]>(config.respuestas_rapidas);
  const [nueva, setNueva] = useState<Rapida>({ t: "", x: "" });
  const [etiq, setEtiq] = useState<Etiqueta[]>(config.etiquetas);
  const [nuevaRegla, setNuevaRegla] = useState("");
  const [salud, setSalud] = useState<Record<string, unknown> | null>(null);
  const [msg, setMsg] = useState("");
  const [tope, setTope] = useState(String(config.tope_ia_usd));
  const [recompra, setRecompra] = useState(String(config.recompra_dias ?? ""));
  useEffect(() => { setEstilo(config.estilo.instrucciones); setRapidas(config.respuestas_rapidas); setEtiq(config.etiquetas); setTope(String(config.tope_ia_usd)); setRecompra(String(config.recompra_dias ?? "")); }, [config]);
  const guardar = async (clave: string, valor: unknown, ok: string) => { const d = await accion({ accion: "config", clave, valor }); if (d?.ok) { setMsg("✅ " + ok); await recargar(); } };
  const regla = async (op: string, texto: string, ok: string) => { const d = await accion({ accion: "regla", op, texto }); if (d?.ok) { setMsg("✅ " + ok); await recargar(); } };
  const mover = (i: number, d: number) => setRapidas((l) => { const n = [...l]; const j = i + d; if (j < 0 || j >= n.length) return l; [n[i], n[j]] = [n[j], n[i]]; return n; });
  return (
    <section className="pb-ajustes">
      {msg && <div className="pb-aviso">{msg}</div>}
      <div className="pb-caja-aj">
        <h3>Estado del bot</h3>
        <p>Modo <b>{config.modo}</b>{config.bot_secret ? "" : " · ⚠️ falta BOT_SECRET en el sitio: el panel no puede hablar con el bot"}.</p>
        <button disabled={ocupado} onClick={async () => { setSalud(null); const d = await accion({ accion: "salud" }); if (d) setSalud(d); }}>Revisar conexión con el bot</button>
        {salud && (
          <ul className="pb-salud">
            <li>✅ El bot contestó</li>
            <li>Modo: {String(salud.modo)}</li>
            <li>WhatsApp: {salud.whatsapp ? "conectado" : "apagado (solo Telegram)"}</li>
            <li>Base de datos: {salud.base ? "conectada" : "SIN base"}</li>
            <li>IA: {String(salud.ia)}</li>
            <li>Catálogo del sitio: {String(salud.catalogo)}</li>
            {salud.numero != null && <li>Número de WhatsApp: {String(salud.numero)}</li>}
            {salud.gastoHoy != null && <li>Gasto de IA hoy: US${Number(salud.gastoHoy).toFixed(2)} de US${Number(salud.topeIaUsd).toFixed(2)} ({String(salud.llamadasHoy)} llamadas)</li>}
          </ul>
        )}
      </div>

      <div className="pb-caja-aj">
        <h3>Gasto de IA</h3>
        <p>
          Hoy: <b>US${config.gasto_ia_hoy.usd.toFixed(2)}</b> en {config.gasto_ia_hoy.llamadas} llamadas
          {config.tope_ia_usd > 0 ? <> · {Math.round((config.gasto_ia_hoy.usd / config.tope_ia_usd) * 100)} % del tope</> : " · sin tope"}.
          Al 80 % llega un aviso a Telegram; al 100 % el bot deja de usar la IA por el resto del día y los chats pasan al equipo.
        </p>
        <label>Tope diario (USD):{" "}
          <InputNumero min={0} max={500} step={1} value={tope} onChange={(e) => setTope(e.target.value)} style={{ width: 90 }} />
        </label>{" "}
        <button className="primario" disabled={ocupado || Number(tope) === config.tope_ia_usd || !(Number(tope) >= 0)} onClick={() => guardar("tope_ia_usd", Number(tope), "Tope de IA guardado")}>Guardar tope</button>
      </div>

      <div className="pb-caja-aj">
        <h3>Recompra</h3>
        <p>A las clientas que compraron hace estos días el bot las invita a ver los lotes nuevos (una vez por compra, de lunes a sábado de 10 a 19 h, nunca a quien pidió no recibir mensajes o tiene una cotización o apartado abiertos). Vacío = 30 días.</p>
        <label>Días después de la compra:{" "}
          <InputNumero min={7} max={180} step={1} value={recompra} placeholder="30" onChange={(e) => setRecompra(e.target.value)} style={{ width: 90 }} />
        </label>{" "}
        <button className="primario" disabled={ocupado || (recompra !== "" && !(Number(recompra) >= 7 && Number(recompra) <= 180)) || String(config.recompra_dias ?? "") === recompra} onClick={() => guardar("recompra_dias", recompra === "" ? 0 : Number(recompra), "Días de recompra guardados")}>Guardar</button>
      </div>

      <div className="pb-caja-aj">
        <h3>Cómo habla</h3>
        <p>Indicaciones de estilo para el bot (mandan sobre sus reglas de forma). Ej.: «Usa más el nombre de la clienta», «No uses la palabra súper». Vacío = como está.</p>
        <textarea rows={5} value={estilo} onChange={(e) => setEstilo(e.target.value)} placeholder="Escribe aquí cómo quieres que hable…" />
        <button className="primario" disabled={ocupado || estilo === config.estilo.instrucciones} onClick={() => guardar("estilo", { instrucciones: estilo }, "Estilo guardado")}>Guardar estilo</button>
      </div>

      <div className="pb-caja-aj">
        <h3>Reglas aprendidas (mandan sobre el prompt)</h3>
        <p>Cuando editas o descartas una propuesta del bot, se guarda la corrección ({config.correcciones} guardadas). «Proponer» saca reglas generales; solo las que apruebes entran al bot.</p>
        <div className="pb-lista-aj">
          {config.reglas.map((r) => <div key={r}><span>{r}</span><button disabled={ocupado} onClick={() => regla("quitar", r, "Regla quitada")}>✕</button></div>)}
          {!config.reglas.length && <small>Sin reglas todavía.</small>}
        </div>
        {config.reglas_propuestas.length > 0 && (
          <>
            <b className="sub">Propuestas por aprobar</b>
            <div className="pb-lista-aj prop">
              {config.reglas_propuestas.map((r) => <div key={r}><span>{r}</span><button disabled={ocupado} title="Aprobar" onClick={() => regla("aprobar", r, "Regla aprobada")}>✓</button><button disabled={ocupado} title="Rechazar" onClick={() => regla("rechazar", r, "Rechazada")}>✕</button></div>)}
            </div>
          </>
        )}
        <div className="fila"><input placeholder="Nueva regla: Cuando pidan X, responde Y" value={nuevaRegla} onChange={(e) => setNuevaRegla(e.target.value)} /><button disabled={ocupado || !nuevaRegla.trim()} onClick={async () => { await regla("agregar", nuevaRegla.trim(), "Regla agregada"); setNuevaRegla(""); }}>Agregar</button></div>
        <button disabled={ocupado} onClick={async () => { const d = await accion({ accion: "reglas-proponer" }); if (d) { setMsg(d.error ? "ℹ️ " + String(d.error) : `🧠 ${Number(d.nuevas) || 0} regla(s) nueva(s) por aprobar`); await recargar(); } }}>🧠 Proponer reglas de las correcciones</button>
      </div>

      <div className="pb-caja-aj">
        <h3>Respuestas rápidas</h3>
        <p>Los botones de arriba de la caja para escribir. El nombre es lo que se ve en el botón.</p>
        <div className="pb-lista-aj">
          {rapidas.map((r, i) => (
            <div key={i}>
              <input className="corto" value={r.t} onChange={(e) => setRapidas((l) => l.map((x, j) => (j === i ? { ...x, t: e.target.value } : x)))} />
              <textarea rows={2} value={r.x} onChange={(e) => setRapidas((l) => l.map((x, j) => (j === i ? { ...x, x: e.target.value } : x)))} />
              <button title="Subir" onClick={() => mover(i, -1)}>↑</button>
              <button title="Quitar" onClick={() => setRapidas((l) => l.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
        </div>
        <div className="fila"><input className="corto" placeholder="Nombre" value={nueva.t} onChange={(e) => setNueva({ ...nueva, t: e.target.value })} /><input placeholder="Texto que se pega" value={nueva.x} onChange={(e) => setNueva({ ...nueva, x: e.target.value })} /><button disabled={!nueva.x.trim()} onClick={() => { setRapidas((l) => [...l, { t: nueva.t.trim() || nueva.x.trim().slice(0, 24), x: nueva.x.trim() }]); setNueva({ t: "", x: "" }); }}>Agregar</button></div>
        <button className="primario" disabled={ocupado} onClick={() => guardar("respuestas_rapidas", rapidas, "Respuestas rápidas guardadas")}>Guardar respuestas rápidas</button>
      </div>

      <div className="pb-caja-aj">
        <h3>Etiquetas de chat</h3>
        {!config.etiquetas_listas && <p>⚠️ Falta correr <code>sql/02-panel-etiquetas.sql</code> (repo del bot) en Supabase para poder ponerlas en los chats.</p>}
        <div className="pb-lista-aj">
          {etiq.map((t, i) => (
            <div key={t.id}>
              <input type="color" value={t.color} className="color" onChange={(e) => setEtiq((l) => l.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)))} />
              <input value={t.nombre} onChange={(e) => setEtiq((l) => l.map((x, j) => (j === i ? { ...x, nombre: e.target.value } : x)))} />
              {t.id !== "prueba" && <button title="Quitar" onClick={() => setEtiq((l) => l.filter((_, j) => j !== i))}>✕</button>}
            </div>
          ))}
        </div>
        <div className="fila">
          <button onClick={() => setEtiq((l) => [...l, { id: `e${Date.now().toString(36)}`, nombre: "Nueva", color: "#64748b" }])}>+ Etiqueta</button>
          <button className="primario" disabled={ocupado} onClick={() => guardar("etiquetas", etiq, "Etiquetas guardadas")}>Guardar etiquetas</button>
        </div>
      </div>

      <div className="pb-caja-aj">
        <h3>Plantillas de WhatsApp</h3>
        <p>Con la ventana de 24 h cerrada solo se puede escribir con una plantilla aprobada por Meta. En el chat, «📨 Mandar plantilla» enseña las aprobadas en el número de The Makeup (las nuevas se dan de alta en Meta).</p>
      </div>
    </section>
  );
}

const estilos = `
  /* Avisos al celular (AvisosCelular.tsx, 18-dic-2026) — se ve en PC y celular */
  .av-caja { background: #fdf3f0; border: 1px solid #f2d3db; border-radius: 12px; padding: 10px 12px; margin: 0 0 14px; font-size: 13.5px; line-height: 1.45; color: #2a1519; }
  .av-caja p { margin: 0 0 8px; }
  .av-caja p:last-child { margin-bottom: 0; }
  .av-caja.compacto { margin: 0 0 12px; }
  .av-caja .av-btn { padding: 8px 14px; font-size: 14px; border-radius: 999px; border: 1px solid #B01E3A; background: #B01E3A; color: #fff; font-weight: 600; cursor: pointer; }
  .av-caja .av-btn.borde { background: #fff; color: #B01E3A; padding: 4px 12px; font-size: 13px; }
  .av-fila { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .av-caja .av-quitar { background: none; border: 0; padding: 0; color: #6e5159; text-decoration: underline; font-size: 12.5px; cursor: pointer; }
  .av-msg { color: #6e5159; font-size: 12.5px; }
  .pb, .pb-login { font-family: Jost, system-ui, sans-serif; color: #2c2420; background: #faf6f0; min-height: 100vh; }
  .pb-login { display: grid; place-items: center; padding: 16px; }
  .pb-card { background: #fff; padding: 24px; border-radius: 14px; width: min(360px, 100%); display: grid; gap: 10px; box-shadow: 0 4px 24px #0001; }
  .pb-card h1 { margin: 0; font-size: 22px; } .pb-card p { margin: 0 0 6px; color: #8a7068; font-size: 14px; }
  .pb input, .pb textarea, .pb-card input { font: inherit; font-size: 16px; padding: 10px; border: 1px solid #d4b8a8; border-radius: 10px; width: 100%; box-sizing: border-box; }
  .pb button, .pb-card button { font: inherit; font-size: 14px; padding: 8px 12px; border-radius: 10px; border: 1px solid #c9807a; background: #fff; color: #9e5550; cursor: pointer; }
  .pb-card button[type=submit] { background: #c9807a; color: #fff; }
  .pb button.on { background: #c9807a; color: #fff; } .pb button:disabled { opacity: .5; }
  .pb-err { color: #b00020; font-size: 14px; } .pb-aviso { background: #fde8e6; color: #9e5550; padding: 8px 16px; }
  .pb-top { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 10px 16px; background: #fff; border-bottom: 1px solid #f2e0d8; position: sticky; top: 0; z-index: 2; }
  .pb-top nav { display: flex; gap: 6px; } .pb-modo { margin-left: auto; font-size: 13px; display: flex; gap: 6px; align-items: center; }
  .pb-chats { display: grid; grid-template-columns: 340px 1fr; height: calc(100vh - 58px); }
  /* Columna flexible y sin encoger (17-dic-2026): en rejilla con alto fijo, las tarjetas con dos renglones de etiquetas se encimaban. */
  .pb-lista { overflow: auto; border-right: 1px solid #f2e0d8; background: #fff; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
  .pb-lista > * { flex: none; }
  .pb-conv { text-align: left; display: block; width: 100%; border: 1px solid #f2e0d8; background: #fff; color: inherit; border-radius: 10px; padding: 8px 10px; }
  .pb-conv.sel { border-color: #c9807a; background: #fdf3f0; } .pb-conv.escalada { border-left: 4px solid #e0a000; } .pb-conv.pausada { opacity: .6; }
  .pb-conv .l1 { display: flex; gap: 6px; align-items: baseline; } .pb-conv .hace { margin-left: auto; color: #8a7068; font-size: 12px; }
  .pb-conv .l2 { font-size: 12px; color: #8a7068; margin-top: 4px; display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
  .pb-conv { border-left-width: 5px !important; }
  .pb-conv.nuevo { background: #fff7f5; } .pb-conv.nuevo b { font-weight: 800; }
  .pb-conv .punto { display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: #e11d48; margin-right: 2px; flex: none; }
  .pb-conv .etq { color: #fff; border-radius: 999px; padding: 1px 8px; font-size: 11px; }
  .pb-filtros { display: flex; flex-wrap: wrap; gap: 4px; }
  .pb-cot-hallada { display: flex; flex-direction: column; gap: 6px; margin: 6px 0; }
  .pb-cot-hallada button { text-align: left; padding: 8px 10px; border: 1px solid #16a34a; background: #eefaf1; border-radius: 10px; font-size: 13px; line-height: 1.4; }
  .pb-cot-hallada small { color: #6b7280; }
  .pb-filtros .chip { padding: 3px 9px; font-size: 12px; border-radius: 999px; }
  .pb-badge { display: inline-block; background: #e11d48; color: #fff; border-radius: 999px; font-size: 11px; padding: 0 7px; margin-left: 6px; }
  .pb-modo .avisos { background: #fde68a; border-color: #e0a000; color: #7a5200; }
  .pb-ficha { margin-top: 6px; font-size: 13px; } .pb-ficha summary { cursor: pointer; color: #9e5550; }
  .pb-ficha .compra { color: #5b4a44; font-size: 12px; margin: 2px 0; } .pb-ficha textarea { margin: 6px 0; font-size: 14px; }
  .pb-hilo { display: grid; grid-template-rows: auto 1fr auto; min-height: 0; }
  .pb-hilo-top { display: flex; gap: 10px; align-items: center; padding: 10px 14px; background: #fff; border-bottom: 1px solid #f2e0d8; flex-wrap: wrap; }
  .pb-hilo-top .sub { font-size: 13px; color: #8a7068; } .pb-hilo-top .acciones { margin-left: auto; display: flex; gap: 6px; flex-wrap: wrap; }
  .pb-hilo-top .volver { display: none; }
  .pb-msgs { overflow: auto; padding: 14px; display: grid; gap: 8px; align-content: start; }
  .pb-msg { max-width: 78%; padding: 8px 12px; border-radius: 12px; font-size: 15px; white-space: pre-wrap; background: #fff; border: 1px solid #f2e0d8; }
  .pb-msg.in { justify-self: start; background: #fff; } .pb-msg.bot { justify-self: end; background: #f2e0d8; }
  .pb-msg.alan { justify-self: end; background: #e8d5a8; } .pb-msg.sis { justify-self: end; background: #eee; }
  .pb-msg.pend { justify-self: end; background: #fff7e0; border-color: #e0a000; }
  .pb-msg .meta { font-size: 11px; color: #8a7068; margin-top: 4px; display: flex; gap: 6px; align-items: center; }
  .pb-msg .meta .borrar { border: 0; background: none; padding: 0 2px; font-size: 12px; cursor: pointer; opacity: .6; } .pb-msg .meta .borrar:hover { opacity: 1; } .pb-msg .tag { font-size: 12px; color: #9e5550; margin-bottom: 4px; }
  .pb-msg .btns { display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; }
  .pb-escribir { display: flex; gap: 8px; padding: 10px 14px; background: #fff; border-top: 1px solid #f2e0d8; align-items: stretch; }
  .pb-escribir .clip { padding: 8px 10px; font-size: 18px; }
  .pb-msg .foto { display: block; max-width: 260px; max-height: 260px; border-radius: 8px; margin: 4px 0; }
  .pb-vacio { color: #8a7068; padding: 20px; }
  .pb-lotes { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 12px; padding: 14px; }
  .pb-nuevo { grid-column: 1 / -1; } .pb-nuevo.abierto { display: flex; gap: 14px; flex-wrap: wrap; background: #fff; border: 1px solid #f2e0d8; border-radius: 12px; padding: 14px; }
  .pb-nuevo .foto { position: relative; width: 150px; height: 190px; border: 1px dashed #c98b80; border-radius: 10px; display: grid; place-items: center; overflow: hidden; cursor: pointer; color: #8a7068; font-size: 14px; }
  .pb-nuevo .foto img { width: 100%; height: 100%; object-fit: cover; } .pb-nuevo .foto input { position: absolute; inset: 0; opacity: 0; cursor: pointer; } .pb-nuevo .foto:focus-within { outline: 2px solid #c98b80; }
  .pb-nuevo .campos { flex: 1 1 260px; min-width: 0; display: flex; flex-direction: column; gap: 12px; } .pb-nuevo .fila { display: flex; gap: 10px; flex-wrap: wrap; }
  .pb-nuevo .fila label { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: #8a7068; } .pb-nuevo .fila select, .pb-nuevo .fila input { font-size: 16px; padding: 8px; border: 1px solid #e3cfc7; border-radius: 8px; background: #fff; width: 120px; }
  .pb-nuevo .marcas { display: flex; gap: 6px 14px; flex-wrap: wrap; font-size: 14px; } .pb-nuevo .marcas label { display: inline-flex; flex-direction: row; align-items: center; gap: 6px; } .pb-nuevo .marcas input { width: auto; margin: 0; } .pb-nuevo .error { color: #b3261e; margin: 0; font-size: 14px; }
  .pb-grupo { grid-column: 1 / -1; margin: 8px 0 0; font-size: 16px; } .pb-grupo small { display: inline; font-weight: 400; font-size: 13px; color: #8a7068; margin-left: 4px; } .pb-grupo.falta small { color: #b3261e; font-weight: 600; }
  .pb-lote { background: #fff; border-radius: 12px; overflow: hidden; border: 1px solid #f2e0d8; display: grid; grid-template-columns: 120px 1fr; }
  .pb-lote img { width: 120px; height: 100%; object-fit: cover; } .pb-lote .sinfoto { background: #eee; display: grid; place-items: center; color: #8a7068; }
  .pb-lote .info { padding: 10px; font-size: 14px; } .pb-lote .desc { color: #8a7068; font-size: 12px; margin-top: 4px; }
  .pb-lote .btns { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; } .pb-lote .btns button { padding: 4px 8px; font-size: 12px; }
  .pb-lote.vendido { opacity: .7; } .pb-lote.retirado { opacity: .5; }
  .est { font-size: 12px; padding: 2px 8px; border-radius: 999px; background: #eee; margin-left: 6px; } .est.disponible { background: #dcf5e3; } .est.apartado { background: #fff1c2; } .est.vendido { background: #f2e0d8; }
  .pb-cots { padding: 14px; overflow: auto; } .pb-cots table { border-collapse: collapse; width: 100%; background: #fff; font-size: 14px; }
  .pb-cots th, .pb-cots td { padding: 8px 10px; border-bottom: 1px solid #f2e0d8; text-align: left; } .pb-cots tr.pagada { background: #f0fbf3; } .pb-cots tr.cerrada { opacity: .6; }
  .pb-cots button.link { border: 0; background: none; color: #9e5550; text-decoration: underline; padding: 0; }
  .pb-cots .chat-cot { display: inline-flex; align-items: center; gap: 3px; margin-left: 8px; padding: 3px 10px; border-radius: 999px; font-size: 12.5px; font-weight: 600; background: #e7f6ec; color: #166534; border: 1px solid #b7e3c4; white-space: nowrap; cursor: pointer; }
  .pb-cots .chat-cot.espera { background: #fde8e8; color: #b91c1c; border-color: #f5b5b5; }
  .pb-modo .campana { font-size: 16px; padding: 5px 10px; position: relative; }
  .pb-modo .campana.alerta { background: #fee2e2; border-color: #e11d48; animation: pb-late 1.6s ease-in-out infinite; }
  @keyframes pb-late { 0%, 100% { transform: rotate(0); } 10% { transform: rotate(-14deg); } 20% { transform: rotate(12deg); } 30% { transform: rotate(-8deg); } 40% { transform: rotate(0); } }
  .pb-conv .campanita { background: #e11d48; color: #fff; border-radius: 999px; font-size: 11px; padding: 1px 7px; font-weight: 600; white-space: nowrap; }
  .pb-conv.sinresp { box-shadow: inset 0 0 0 1px #e11d48; }
  .pb-hilo-top .etq { color: #fff; border-radius: 999px; padding: 1px 9px; font-size: 12px; margin-right: 6px; display: inline-block; }
  .pb-hilo-top .etq.suave { background: #eef6ee; color: #3f6b46; } .pb-hilo-top .etq.alerta { background: #fde7d7; color: #9a3412; }
  .pb-hilo-top .sub { margin-top: 4px; }
  .pb-hilo { grid-template-rows: auto auto 1fr auto; }
  .pb-banda { background: #fee2e2; color: #9f1239; padding: 8px 14px; font-size: 14px; display: flex; gap: 10px; align-items: center; flex-wrap: wrap; border-bottom: 1px solid #fecdd3; }
  .pb-banda button { padding: 4px 10px; font-size: 13px; }
  .pb-banda.gris { background: #f3f0ec; color: #5b4a44; border-bottom-color: #e7ded6; }
  .pb-bandas { display: grid; min-width: 0; }
  .pb-banda.b2-temas { background: #fff7e6; color: #7c4a03; border-bottom-color: #fde3b0; }
  .b2-tema { background: #fff; border: 1px solid #f5d08a; border-radius: 10px; padding: 2px 4px 2px 8px; display: inline-flex; gap: 6px; align-items: center; font-size: 13px; }
  .b2-tema button { padding: 1px 6px; }
  .pb-banda.b2-ind { background: #eef2ff; color: #3730a3; border-bottom-color: #c7d2fe; }
  .b2-prog input, .b2-prog select, .b2-prog textarea { font: inherit; font-size: 13px; padding: 4px 6px; border: 1px solid #d4b8a8; border-radius: 8px; background: #fff; }
  .b2-prog textarea { flex: 1 1 260px; min-width: 200px; }
  .b2-prog small { flex-basis: 100%; color: #8a7068; }
  .pb-sel-etq { font: inherit; font-size: 13px; padding: 6px 8px; border: 1px solid #d4b8a8; border-radius: 10px; background: #fff; }
  .pb-etiq { display: flex; flex-wrap: wrap; gap: 5px; } .pb-etiq button { padding: 3px 10px; font-size: 12px; border-radius: 999px; background: #fff; }
  .pb-mas button.peligro { border-color: #e11d48; color: #be123c; }
  .pb-reactivar { padding: 8px 14px 0; display: grid; gap: 6px; } .pb-reactivar small { color: #8a7068; }
  .pb-plantilla { margin-top: 10px; display: grid; gap: 6px; background: #fff; border: 1px solid #fed7aa; border-radius: 10px; padding: 10px; color: #2c2420; }
  .pb-plantilla select { font: inherit; font-size: 14px; padding: 8px; border: 1px solid #d4b8a8; border-radius: 10px; background: #fff; }
  .pb-plantilla .cuerpo { white-space: pre-wrap; font-size: 13px; background: #faf6f0; border-radius: 8px; padding: 8px; }
  .pb-plantilla label { display: grid; gap: 2px; } .pb-plantilla label span { font-size: 12px; color: #8a7068; } .pb-plantilla .nota { font-size: 12px; color: #8a7068; margin: 0; }
  .pb-ajustes { padding: 14px; display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 12px; align-items: start; }
  .pb-ajustes > .pb-aviso { grid-column: 1 / -1; border-radius: 10px; }
  .pb-caja-aj { background: #fff; border: 1px solid #f2e0d8; border-radius: 12px; padding: 12px 14px; display: grid; gap: 8px; font-size: 14px; }
  .pb-caja-aj h3 { margin: 0; font-size: 16px; } .pb-caja-aj p { margin: 0; color: #8a7068; font-size: 13px; } .pb-caja-aj .sub { font-size: 13px; }
  .pb-caja-aj button.primario:not(:disabled) { background: #c9807a; color: #fff; }
  .pb-caja-aj .fila { display: flex; gap: 6px; flex-wrap: wrap; } .pb-caja-aj .fila input { flex: 1; min-width: 120px; }
  .pb-lista-aj { display: grid; gap: 6px; } .pb-lista-aj > div { display: flex; gap: 6px; align-items: center; } .pb-lista-aj > div > span { flex: 1; }
  .pb-lista-aj.prop > div { background: #fffbeb; border-radius: 8px; padding: 4px 6px; }
  .pb-lista-aj button { padding: 4px 9px; font-size: 13px; flex: none; } .pb-lista-aj textarea { font-size: 14px; flex: 1; }
  .pb-caja-aj input.corto { max-width: 130px; flex: none; } .pb-caja-aj input.color { width: 42px; padding: 2px; flex: none; height: 36px; }
  .pb-salud { margin: 0; padding-left: 18px; font-size: 13px; }
  .pb-dia { text-align: center; font-size: 12px; color: #8a7068; margin: 8px 0 2px; }
  .pb-grupo { display: grid; }
  .pb-caja { background: #fff; border-top: 1px solid #f2e0d8; }
  .pb-caja .pb-escribir { border-top: 0; padding-top: 4px; }
  .pb-rapidas { display: flex; gap: 6px; flex-wrap: wrap; padding: 8px 14px 0; }
  .pb-rapidas .chip { padding: 3px 10px; font-size: 12px; border-radius: 999px; }
  .pb-quien { display: block; color: #8a7068; font-size: 12px; padding: 0 14px 8px; }
  .pb-cerrada { background: #fff7ed; color: #9a3412; padding: 12px 14px; font-size: 14px; border-top: 1px solid #fed7aa; }
  .pb-chats.con-hilo { grid-template-columns: 320px 1fr 330px; }
  .pb-lado { background: #fff; border-left: 1px solid #f2e0d8; overflow: auto; padding: 12px 14px; font-size: 14px; }
  .pb-lado-top { display: flex; align-items: center; justify-content: space-between; } .pb-lado h3 { margin: 0; font-size: 17px; }
  .pb-lado .cerrar { display: none; padding: 2px 9px; }
  .pb-lado h4 { margin: 0 0 6px; font-size: 14px; color: #9e5550; }
  .pb-campos { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 8px; margin: 10px 0 8px; }
  .pb-campos label { display: grid; gap: 2px; } .pb-campos label.ancho { grid-column: 1 / -1; }
  .pb-campos span { font-size: 11px; color: #8a7068; } .pb-campos input { padding: 7px 9px; }
  .pb-lado .btns { display: flex; gap: 6px; flex-wrap: wrap; margin: 6px 0; } .pb-lado .btns button, .pb-lado .btn { padding: 5px 10px; font-size: 13px; }
  .pb-lado .btn { border: 1px solid #c9807a; border-radius: 10px; color: #9e5550; text-decoration: none; }
  .pb-nuevo button.primario:not(:disabled) { background: #c9807a; color: #fff; }
  .pb-lado button.primario:not(:disabled) { background: #c9807a; color: #fff; }
  .pb-lado .nota { color: #8a7068; font-size: 12px; margin: 4px 0 8px; }
  .pb-lado .bloque { border-top: 1px solid #f2e0d8; padding-top: 10px; margin-top: 10px; }
  .pb-lado .kv { display: flex; justify-content: space-between; gap: 8px; font-size: 13px; margin: 3px 0; } .pb-lado .kv span { color: #8a7068; }
  .pb-lado .cot { border: 1px solid #f2e0d8; border-radius: 10px; padding: 8px; margin-bottom: 6px; } .pb-lado .cot.pagada { background: #f0fbf3; }
  .pb-lado .cot small { color: #8a7068; font-size: 12px; } .pb-lado .compra { font-size: 12px; color: #5b4a44; margin: 3px 0; }
  .pb-lado textarea { font-size: 14px; margin-bottom: 6px; }
  .pb-hilo-top .ver-ficha { display: none; }
  .pb-evento { justify-self: center; text-align: center; font-size: 12px; color: #6b5a54; background: #f1ebe5; border-radius: 999px; padding: 3px 12px; max-width: 92%; }
  .pb-mas, .pb-menu { position: relative; }
  .pb-mas summary, .pb-menu summary { list-style: none; cursor: pointer; font-size: 14px; padding: 8px 12px; border-radius: 10px; border: 1px solid #c9807a; color: #9e5550; background: #fff; }
  .pb-mas summary::-webkit-details-marker, .pb-menu summary::-webkit-details-marker { display: none; }
  .pb-mas > div, .pb-menu > div { position: absolute; right: 0; top: calc(100% + 4px); z-index: 6; background: #fff; border: 1px solid #f2e0d8; border-radius: 12px; box-shadow: 0 8px 24px #0002; padding: 6px; display: grid; gap: 4px; min-width: 180px; }
  .pb-menu > div span { font-size: 13px; padding: 4px 8px; }
  .solo-movil { display: none; }
  .pb-embudo, .pb-clientes { padding: 12px 14px; }
  .pb-mas-lista { width: 100%; font-size: 13px !important; padding: 6px !important; }
  .pb-kpis { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
  .pb-kpis > div { background: #fff; border: 1px solid #f2e0d8; border-radius: 12px; padding: 8px 12px; min-width: 120px; display: grid; }
  .pb-kpis b { font-size: 20px; } .pb-kpis span { font-size: 12px; color: #8a7068; }
  .pb-kpis .alerta { border-color: #e11d48; background: #fff1f2; } .pb-kpis .alerta b { color: #e11d48; }
  .pb-filtros-embudo { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 10px; }
  .pb-filtros-embudo input:not([type=checkbox]) { max-width: 320px; } .pb-filtros-embudo select { font: inherit; font-size: 14px; padding: 8px; border: 1px solid #d4b8a8; border-radius: 10px; background: #fff; }
  .pb-filtros-embudo .chk { font-size: 14px; display: flex; gap: 6px; align-items: center; } .pb-filtros-embudo .chk input { width: auto; }
  .pb-columnas { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(230px, 1fr); gap: 10px; overflow-x: auto; padding-bottom: 8px; align-items: start; }
  .pb-col { background: #f6efe8; border-radius: 12px; border-top: 4px solid #ccc; display: grid; grid-template-rows: auto 1fr; max-height: calc(100vh - 260px); min-height: 200px; }
  .pb-col-top { display: flex; justify-content: space-between; gap: 6px; padding: 8px 10px; font-size: 13px; } .pb-col-top span { color: #8a7068; white-space: nowrap; }
  .pb-col-items { overflow-y: auto; padding: 0 8px 8px; display: grid; gap: 6px; align-content: start; }
  .pb-col .vacio { color: #b6a49c; text-align: center; font-size: 13px; }
  .pb-card { text-align: left; width: 100%; background: #fff !important; color: inherit !important; border: 1px solid #f2e0d8 !important; border-radius: 10px !important; padding: 7px 9px !important; display: grid; gap: 4px; }
  .pb-card:hover { border-color: #c9807a !important; } .pb-card.sinresp { box-shadow: inset 0 0 0 1px #e11d48; }
  .pb-card .l1 { display: flex; gap: 5px; align-items: baseline; font-size: 14px; } .pb-card .l1 b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .pb-card .hace { margin-left: auto; font-size: 11px; color: #8a7068; }
  .pb-card .l2 { display: flex; flex-wrap: wrap; gap: 4px; font-size: 11px; color: #8a7068; } .pb-card .l2 span { background: #f6efe8; border-radius: 999px; padding: 0 7px; }
  .pb-card .l2 .monto { background: #e8f0fe; color: #1e40af; font-weight: 600; } .pb-card .l2 .ap { background: #ede9fe; color: #6d28d9; } .pb-card .l2 .cli { background: #dcfce7; color: #166534; }
  .pb-card .l2 .campanita { background: #e11d48; color: #fff; } .pb-card .l3 { font-size: 11px; color: #9f1239; }
  .pb-clientes table tr { cursor: pointer; } .pb-clientes tr.abierta { background: #fdf3f0; } .pb-clientes .sub { font-size: 12px; color: #8a7068; }
  .pb-clientes .etq { color: #fff; border-radius: 999px; padding: 1px 8px; font-size: 11px; }
  .pb-clientes tr.ficha { cursor: default; background: #fffaf7; } .pb-ficha-cli { display: flex; gap: 20px; flex-wrap: wrap; justify-content: space-between; padding: 6px 2px; }
  .pb-ficha-cli .compra { font-size: 13px; margin: 3px 0; } .pb-ficha-cli .nota { font-size: 12px; color: #8a7068; } .pb-ficha-cli .acc { display: flex; gap: 6px; align-items: flex-start; }
  .pb-ficha-cli .btn { border: 1px solid #c9807a; border-radius: 10px; color: #9e5550; text-decoration: none; padding: 8px 12px; font-size: 14px; }
  @media (max-width: 1100px) {
    .pb-chats.con-hilo { grid-template-columns: 320px 1fr; }
    .pb-hilo-top .ver-ficha { display: inline-block; }
    .pb-lado { display: none; position: fixed; top: 0; right: 0; bottom: 0; width: min(380px, 100%); z-index: 5; box-shadow: -8px 0 24px #0002; }
    .pb-lado.ver { display: block; } .pb-lado .cerrar { display: inline-block; }
  }
  @media (max-width: 760px) {
    .pb-chats, .pb-chats.con-hilo { grid-template-columns: 1fr; }
    .pb-chats.con-hilo .pb-lista { display: none; } .pb-chats:not(.con-hilo) .pb-hilo { display: none; }
    .pb-hilo-top .volver { display: inline-block; } .pb-msg { max-width: 92%; }
    .pb-hilo-top { padding: 8px 10px; gap: 6px; } .pb-hilo-top .acciones { margin-left: 0; gap: 4px; }
    .pb-hilo-top .acciones button { padding: 4px 8px; font-size: 12px; }
    .pb-top { padding: 6px 8px; gap: 6px; flex-wrap: nowrap; overflow-x: auto; } .pb-top > strong { display: none; }
    .pb-top nav { gap: 4px; } .pb-top nav button, .pb-modo button { padding: 5px 8px; font-size: 13px; white-space: nowrap; }
    .pb-modo .campana { padding: 4px 8px; font-size: 15px; } .pb-modo .avisos .txt-largo { display: none; }
    .solo-ancho { display: none !important; } .solo-movil { display: inline-block; }
    .pb-mas summary, .pb-menu summary { padding: 4px 9px; font-size: 12px; }
    .pb-hilo-top .volver { padding: 2px 10px; font-size: 16px; }
    .pb-rapidas { flex-wrap: nowrap; overflow-x: auto; padding-bottom: 2px; } .pb-rapidas .chip { white-space: nowrap; flex: none; }
    .pb-banda { padding: 6px 10px; font-size: 13px; }
    .pb-ajustes { grid-template-columns: 1fr; padding: 10px; }
    .pb-lista-aj > div { flex-wrap: wrap; } .pb-caja-aj input.corto { max-width: none; flex: 1; }
  }
  /* ═══ Panel en el celular (17-dic-2026) ═══ Alan: "no se ven bien las conversaciones, ni las fichas, los textos se
     estorban". Barra abajo al alcance del pulgar, chat abierto a pantalla completa (como WhatsApp) con el buscador
     de la lista siempre a la vista, filtros en una tira, tablas que se deslizan con la 1a columna fija,
     16 px en lo que se escribe y botones de al menos 38 px. Todo dentro de @media: en la PC no cambia nada. */
  .pb-abajo, .pb-hoja-fondo { display: none; }
  @media (max-width: 760px) {
    .pb { padding-bottom: calc(70px + env(safe-area-inset-bottom)); }
    .pb-top { padding: calc(6px + env(safe-area-inset-top)) 10px 6px; }
    .pb-top > strong { display: inline; font-size: 16px; white-space: nowrap; }
    .pb-top nav { display: none; }
    .pb button { min-height: 38px; }
    .pb .chip, .pb .etq, .pb-conv, .pb-card, .pb-msg .meta .borrar { min-height: 0; }
    .pb .chip { min-height: 34px; }
    .pb select, .pb .pb-sel-etq, .pb-filtros-embudo select, .b2-prog input, .b2-prog select, .b2-prog textarea, .pb-plantilla select { font-size: 16px !important; min-height: 40px; }

    /* Barra de abajo */
    .pb-abajo {
      display: grid; grid-template-columns: repeat(5, 1fr); position: fixed; left: 0; right: 0; bottom: 0; z-index: 25;
      background: rgba(255,255,255,.97); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
      border-top: 1px solid #f2e0d8; padding: 4px 4px calc(4px + env(safe-area-inset-bottom));
    }
    .pb .pb-abajo-tab {
      position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
      min-height: 54px; border: 0; background: none; border-radius: 12px; padding: 4px 0; color: #8a7068; -webkit-tap-highlight-color: transparent;
    }
    .pb-abajo-tab .ico { font-size: 21px; line-height: 1; filter: grayscale(1); opacity: .7; }
    .pb-abajo-tab .txt { font-size: 11px; font-weight: 600; white-space: nowrap; }
    .pb .pb-abajo-tab.on { background: none; color: #9e5550; }
    .pb-abajo-tab.on .ico { filter: none; opacity: 1; } .pb-abajo-tab.on .txt { font-weight: 800; }
    .pb-abajo-tab .pb-badge { position: absolute; top: 2px; left: calc(50% + 6px); margin: 0; }
    .pb-hoja-fondo { display: block; position: fixed; inset: 0; z-index: 45; background: rgba(44,36,32,.45); animation: pb-aparece .15s ease-out; }
    .pb-hoja { position: absolute; left: 0; right: 0; bottom: 0; max-height: 80dvh; overflow: auto; background: #fff; border-radius: 20px 20px 0 0; padding: 8px 14px calc(18px + env(safe-area-inset-bottom)); animation: pb-sube .2s ease-out; }
    .pb-hoja .asa { width: 42px; height: 5px; border-radius: 9px; background: #e3cfc7; margin: 2px auto 12px; }
    .pb-hoja .rejilla { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .pb .pb-hoja .rejilla button { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; min-height: 84px; border-radius: 14px; border: 1px solid #f2e0d8; background: #faf6f0; color: #2c2420; font-size: 13px; font-weight: 600; }
    .pb .pb-hoja .rejilla button.on { border-color: #c9807a; background: #fdf3f0; color: #9e5550; }
    .pb-hoja .rejilla .ico { font-size: 26px; line-height: 1; }
    .pb-hoja .modo { margin: 12px 2px 0; font-size: 13px; color: #8a7068; }

    /* Chats: la lista llena la pantalla entre la barra de arriba y la de abajo; el buscador no se va al deslizar. */
    .pb-chats { height: calc(100dvh - 52px - 66px - env(safe-area-inset-top) - env(safe-area-inset-bottom)); }
    /* En columna flexible: en rejilla con alto fijo los renglones se encogían y las tarjetas se encimaban. */
    .pb-lista { padding: 0 8px 8px; gap: 8px; display: flex; flex-direction: column; } .pb-lista > * { flex: none; }
    .pb-lista > input:first-child { position: sticky; top: 0; z-index: 2; margin-top: 0; border-radius: 12px; box-shadow: 0 6px 8px -6px #0002; border-top: 8px solid #fff; background-clip: padding-box; }
    .pb-filtros { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; margin: 0 -8px; padding: 0 8px 2px; }
    .pb-filtros::-webkit-scrollbar { display: none; }
    .pb-filtros .chip { flex: none; white-space: nowrap; font-size: 13px; padding: 4px 12px; }
    .pb-conv { padding: 10px 12px; border-radius: 12px; }
    .pb-conv .l1 { font-size: 15px; } .pb-conv .l1 b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
    .pb-conv .l2 { gap: 5px; } .pb-conv .etq { font-size: 11.5px; padding: 2px 8px; }
    /* Conversación abierta: a pantalla completa, tapa la barra de abajo (como WhatsApp). */
    .pb-chats.con-hilo .pb-hilo { position: fixed; inset: 0; z-index: 30; background: #faf6f0; height: 100dvh; padding-top: env(safe-area-inset-top); padding-bottom: calc(14px + max(env(safe-area-inset-bottom, 0px), 22px)); }
    /* ↑ La orilla de abajo es del gesto de salir del iPhone y del Android: los botones van arriba de ella (Alan,
       21-dic-2026). Con mínimo fijo porque sin viewport-fit=cover el teléfono reporta 0. */
    .pb-hilo-top { position: relative; flex-wrap: wrap; align-items: flex-start; }
    .pb-hilo-top > div:not(.acciones) { flex: 1 1 0; min-width: 0; } /* la flecha y el nombre en el mismo renglón */
    .pb-hilo-top > div:not(.acciones) > b { font-size: 16px; }
    .pb-hilo-top .sub { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
    .pb .pb-hilo-top .volver { min-width: 40px; min-height: 40px; padding: 0; font-size: 20px; border: 0; }
    .pb-hilo-top .acciones { width: 100%; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
    .pb-hilo-top .acciones > * { flex: none; }
    .pb-hilo-top .acciones button, .pb-mas summary { min-height: 36px; font-size: 13px !important; padding: 6px 10px !important; }
    .pb-mas > div, .pb-menu > div { position: fixed; top: auto; left: 8px; right: 8px; min-width: 0; }
    /* minmax(0,…): con la columna en automático medía lo que la tira de respuestas rápidas (580px) y «Enviar»
       quedaba fuera de la pantalla, a la derecha. */
    .pb-chats, .pb-chats.con-hilo, .pb-hilo, .pb-bandas, .pb-msgs { grid-template-columns: minmax(0, 1fr); }
    .pb-msg, .pb-evento { overflow-wrap: anywhere; }
    .pb-msgs { padding: 10px; }
    .pb-escribir { padding: 8px 10px; }
    .pb-escribir textarea { font-size: 16px; }
    .pb-lado { z-index: 35; width: 100%; padding-bottom: calc(14px + max(env(safe-area-inset-bottom, 0px), 22px)); }
    .pb-msg .foto { max-width: 100%; }

    /* Embudo: KPIs en dos columnas y las columnas como carrusel. */
    .pb-embudo, .pb-clientes { padding: 10px; }
    .pb-kpis { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .pb-kpis > div { min-width: 0; padding: 8px 10px; } .pb-kpis b { font-size: 18px; } .pb-kpis span { font-size: 11px; line-height: 1.25; }
    .pb-filtros-embudo { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; margin: 0 -10px 10px; padding: 0 10px 2px; display: grid; grid-auto-flow: column; grid-template-rows: auto auto; grid-auto-columns: max-content; }
    .pb-filtros-embudo::-webkit-scrollbar { display: none; }
    .pb-filtros-embudo > * { grid-row: 2; white-space: nowrap; }
    .pb-filtros-embudo > input:first-child { grid-row: 1; grid-column: 1 / span 12; position: sticky; left: 0; width: calc(100vw - 20px); max-width: none !important; }
    .pb-columnas { grid-auto-columns: 84vw; scroll-snap-type: x mandatory; } .pb-col { scroll-snap-align: start; max-height: none; }

    /* Tablas (cotizaciones y clientes): se deslizan a lo ancho; la 1a columna se queda fija. */
    .pb-cots { padding: 10px; }
    .pb-cots table { display: block; overflow-x: auto; -webkit-overflow-scrolling: touch; border: 1px solid #f2e0d8; border-radius: 12px; }
    .pb-cots th, .pb-cots td { white-space: nowrap; padding: 10px; }
    .pb-cots tr:not(.ficha) > td:first-child, .pb-cots th:first-child { position: sticky; left: 0; z-index: 1; background: #fff; box-shadow: 1px 0 0 #f2e0d8; }
    .pb-cots tr.pagada > td:first-child { background: #f0fbf3; }
    .pb-cots .chat-cot { display: flex; margin: 6px 0 0; min-height: 36px; padding: 6px 12px; font-size: 13.5px; border-radius: 10px; }
    .pb-cots tr.ficha > td { white-space: normal; }
    /* La ficha abierta ocupa lo que se ve de la pantalla (no lo ancho de la tabla) y no se va al deslizar. */
    .pb-ficha-cli { flex-direction: column; gap: 10px; position: sticky; left: 10px; width: calc(100vw - 64px); } .pb-ficha-cli .acc { flex-wrap: wrap; }

    /* Lotes: una tarjeta por renglón */
    .pb-lotes { grid-template-columns: 1fr; padding: 10px; gap: 10px; }
    .pb-lote { grid-template-columns: 96px 1fr; } .pb-lote img { width: 96px; }
    .pb-lote .btns button { min-height: 36px; padding: 6px 10px; font-size: 13px; }
    .pb-nuevo .foto { width: 100%; height: 180px; }
  }
  .pb-esqueleto { display: grid; gap: 10px; padding: 12px; max-width: 860px; }
  .pb-esqueleto span { height: 72px; border-radius: 12px; background: #f2e0d8; animation: pb-late 1s ease-in-out infinite alternate; }
  @keyframes pb-late { from { opacity: .45; } to { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { .pb-esqueleto span { animation: none; } }
  @keyframes pb-aparece { from { opacity: 0; } }
  @keyframes pb-sube { from { transform: translateY(40px); opacity: .4; } }
`;
