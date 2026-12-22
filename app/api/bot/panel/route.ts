import { entregaManoDe } from "../../../lib/entregaMano";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminSupabase, createServerSupabase } from "../../../lib/supabase";

// Datos y acciones del PANEL del bot vendedor (/panel-bot). Lee las tablas
// mk_* del bot con la service role y, para lo que necesita al bot vivo
// (mandar un texto, aprobar una propuesta), le habla al servicio en Railway
// con el BOT_SECRET. Protegido con la sesión de Supabase Auth del personal
// (los mismos usuarios del panel de inventario).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// "Proponer reglas" y "Reactivar" esperan a la IA del bot (hasta ~55 s).
export const maxDuration = 60;

type Usuario = { id: string; email?: string | null };
const sesiones = new Map<string, { u: Usuario; hasta: number }>();

/** Vence el token según su propio `exp` (JWT); si no se puede leer, 5 min. */
function venceToken(token: string) {
  try {
    const exp = Number(JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).exp) * 1000;
    if (exp) return exp;
  } catch { /* token raro: se usa el tope */ }
  return Date.now() + 5 * 60_000;
}

async function usuario(req: Request): Promise<Usuario | null> {
  const auth = req.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return null;
  // Un token ya verificado se recuerda hasta 5 min (y nunca más allá de su vencimiento): el panel
  // pregunta cada 10 s y cada vuelta a Supabase Auth costaba ~0.3 s.
  const ya = sesiones.get(token);
  if (ya && ya.hasta > Date.now()) return ya.u;
  try {
    const { data, error } = await createServerSupabase().auth.getUser(token);
    if (error || !data?.user) return null;
    const u = { id: data.user.id, email: data.user.email };
    if (sesiones.size > 200) sesiones.clear();
    sesiones.set(token, { u, hasta: Math.min(Date.now() + 5 * 60_000, venceToken(token)) });
    return u;
  } catch {
    return null;
  }
}

const j = (data: unknown, status = 200) => NextResponse.json(data, { status });

type Sb = ReturnType<typeof createAdminSupabase>;

/** Respuestas rápidas iniciales (las de antes, fijas en el panel). Se editan en Ajustes. */
const RAPIDAS_DEFAULT = [
  { t: "Pedir CP", x: "¿Me compartes tu código postal para cotizarte el envío?" },
  { t: "Datos de envío", x: "Para mandarte tu pedido necesito tu nombre completo, calle y número, colonia, código postal, ciudad y un teléfono de contacto." },
  { t: "Lo reviso", x: "Déjame revisarlo y en un momento te confirmo." },
  { t: "Formas de pago", x: "En el link puedes pagar por transferencia o en OXXO. En cuanto se refleje te aviso por aquí." },
  { t: "Foto antes de enviar", x: "Antes de enviarlo te mando foto de tu lote ya armado." },
  { t: "Ya salió", x: "Tu pedido ya salió. Te paso la guía por aquí para que lo rastrees." },
];
/** Etiquetas iniciales. «Prueba» siempre existe: con ella se puede borrar una conversación de prueba. */
const ETIQUETA_PRUEBA = { id: "prueba", nombre: "🧪 Prueba", color: "#64748b" };
const ETIQUETAS_DEFAULT = [
  { id: "vip", nombre: "⭐ VIP", color: "#db2777" },
  { id: "revendedora", nombre: "Revendedora", color: "#16a34a" },
  { id: "contra-entrega", nombre: "Contra entrega", color: "#ea580c" },
  { id: "seguimiento", nombre: "Dar seguimiento", color: "#3b82f6" },
  ETIQUETA_PRUEBA,
];
const faltaColumna = (msg: string | undefined) => /etiquetas/.test(msg || "") && /column|does not exist|schema cache/i.test(msg || "");
const tel10 = (v: unknown) => String(v ?? "").replace(/\D/g, "").slice(-10);

/** Campos de la ficha de la clienta que el equipo puede editar desde el panel (el bot también los llena). */
const CAMPOS_CLIENTA = ["nombre", "telefono", "email", "calle", "numero", "colonia", "cp", "municipio", "estado", "referencias"] as const;

/** Nombre corto de quien usa el panel, para firmar sus mensajes ("Mar · panel"). */
function nombreDe(email: string | null | undefined) {
  const e = String(email || "").toLowerCase();
  if (e.startsWith("mar.") || e.startsWith("mar@")) return "Mar";
  if (e.includes("alan")) return "Alan";
  const p = e.split("@")[0].split(/[._-]/)[0];
  return p ? p[0].toUpperCase() + p.slice(1) : "Equipo";
}

type MapaCompras = Map<string, { n: number; total: number; ultima: number; nombre: string | null; detalle: { total: number; fecha: number; que: string; mano?: string }[] }>;
let comprasCache: { hasta: number; p: Promise<MapaCompras> } | null = null;

/** Igual que leerComprasPorTelefono, pero recordada 60 s (y una sola lectura aunque lleguen varias peticiones juntas). */
function comprasPorTelefono(sb: Sb): Promise<MapaCompras> {
  if (comprasCache && comprasCache.hasta > Date.now()) return comprasCache.p;
  const p = leerComprasPorTelefono(sb).catch((e) => { comprasCache = null; throw e; });
  comprasCache = { hasta: Date.now() + 60_000, p };
  return p;
}

/** Compras pagadas en la web y por el bot, agrupadas por teléfono a 10 dígitos. */
async function leerComprasPorTelefono(sb: Sb): Promise<MapaCompras> {
  const { data } = await sb.from("ordenes_web").select("id,total,wpp,envio,fecha_pago,creado_en,cliente,items").eq("status", "pagado").order("creado_en", { ascending: false }).limit(1000);
  const m = new Map<string, { n: number; total: number; ultima: number; nombre: string | null; detalle: { total: number; fecha: number; que: string; mano?: string }[] }>();
  for (const o of data || []) {
    const env = (o.envio || {}) as Record<string, unknown>;
    const t = tel10(o.wpp) || tel10(env.telefono);
    if (t.length !== 10) continue;
    const fecha = Number(o.fecha_pago || o.creado_en) || 0;
    const que = ((o.items || []) as { nombre?: string; ref?: string; qty?: number }[]).map((i) => `${(i.qty ?? 1) > 1 ? i.qty + "× " : ""}${i.nombre || i.ref}`).join(" + ");
    const x = m.get(t) || { n: 0, total: 0, ultima: 0, nombre: (o.cliente as string | null) || null, detalle: [] as { total: number; fecha: number; que: string; mano?: string }[] };
    x.n++; x.total += Number(o.total) || 0; x.ultima = Math.max(x.ultima, fecha); x.detalle.push({ total: Number(o.total) || 0, fecha, que, mano: entregaManoDe(env)?.lugar || String(env.contra_entrega || "") || undefined });
    m.set(t, x);
  }
  return m;
}

/**
 * Etapa del CRM calculada con lo que ya se sabe (no hay que capturar nada):
 * nueva → interesada → cotizada → apartada → clienta → recompra; perdida si dijo que no.
 */
/**
 * Etapa del EMBUDO (una sola por conversación), calculada con lo que ya existe (nada se captura a mano).
 * Orden de prioridad: lo urgente primero.
 *   sin_atender  → el bot se la PASÓ al equipo (queja) y nadie del equipo ha actuado desde entonces. Los avisos en
 *                  que el bot sigue atendiendo no cuentan (Alan, 14-dic-2026): salen como 🔔 en su etapa normal
 *   por_confirmar→ dijo que transfirió (pago o apartado) o mandó comprobante sin confirmar
 *   en_control   → en control de alguien del equipo
 *   compro       → su cotización está pagada
 *   apartada     → pagó el anticipo
 *   seguimiento  → pidió tiempo ("lo checo", "dame unos días"), con o sin cotización; no es perdida
 *   cotizada     → tiene link sin pagar
 *   compro       → compró antes y no tiene cotización abierta (clienta que regresa)
 *   perdida      → dijo que no
 *   contacto     → solo escribió
 */
function etapaDe(c: Record<string, unknown>, cot: Record<string, unknown> | null, compras: number, ultimaAccionEquipo: string | null, ultimaCompra = 0) {
  const r = (c.resumen || { noInteresadaEn: c.noInteresadaEn, pidioTiempo: c.pidioTiempo, interes: c.interes, escalacion: c.escalacion, comprobante: c.comprobante }) as Record<string, unknown>;
  const esc = (r.escalacion || null) as { fecha?: string } | null;
  const comp = (r.comprobante || null) as { cotizacionId?: string; confirmadoEn?: string; rechazadoEn?: string } | null;
  if (c.estado === "escalada") {
    const desde = esc?.fecha || String(c.creada || "");
    if (!ultimaAccionEquipo || ultimaAccionEquipo < desde) return "sin_atender";
  }
  if (cot && !cot.pagada) {
    const avisoTransfer = Boolean(cot.transferencia_aviso_en) || cot.apartado_pago_id === "AVISO-SPEI";
    const compPendiente = comp && comp.cotizacionId === cot.id && !comp.confirmadoEn && !comp.rechazadoEn;
    if ((avisoTransfer && !(Number(cot.apartado_monto) > 0 && cot.apartado_pago_id === "AVISO-SPEI")) || compPendiente) return "por_confirmar";
  }
  if (c.estado === "escalada") return "en_control";
  if (cot?.pagada) return "compro";
  if (Number(cot?.apartado_monto) > 0) return "apartada";
  const pt = (r.pidioTiempo || null) as { en?: string } | null;
  if (pt && !r.noInteresadaEn && ultimaCompra < Date.parse(pt.en || "")) return "seguimiento"; // si ya compró después, es compra
  if (cot) return "cotizada";
  if (compras >= 1) return "compro";
  if (r.noInteresadaEn) return "perdida";
  return "contacto";
}

export async function GET(req: Request) {
  if (!(await usuario(req))) return j({ error: "Sesión no válida" }, 401);
  const url = new URL(req.url);
  const q = url.searchParams.get("q") || "";
  const sb = createAdminSupabase();
  try {
    if (q === "version") return j({ version: process.env.PANEL_VERSION || "" });
    // Buscar de qué chat salió una cotización (llega un pago con el folio y no
    // se sabe de quién es). 1) la tabla del bot; 2) quién la creó en el sitio;
    // 3) el teléfono de envío contra las conversaciones.
    if (q === "buscar-cot") {
      const folio = (url.searchParams.get("id") || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
      if (folio.length < 4) return j({ resultados: [] });
      const [{ data: bots }, { data: sitio }] = await Promise.all([
        sb.from("mk_cotizaciones").select("id,canal_id").ilike("id", `${folio}%`).limit(5),
        sb.from("cotizaciones").select("id,cliente_nombre,total,pagada,creada_por,envio,transferencia_aviso_en").ilike("id", `${folio}%`).limit(5),
      ]);
      const ids = [...new Set([...(bots || []).map((b) => b.id), ...(sitio || []).map((c) => c.id)])];
      const resultados = [];
      for (const id of ids) {
        const c = (sitio || []).find((x) => x.id === id);
        let canal = (bots || []).find((b) => b.id === id)?.canal_id || null;
        const cp = String(c?.creada_por || "");
        if (!canal && cp.startsWith("bot:")) canal = cp.slice(4);
        const env = (c?.envio || {}) as Record<string, string>;
        const tel = String(env.telefono || "").replace(/\D/g, "").slice(-10);
        if (!canal && tel.length === 10) {
          const { data: cv } = await sb.from("mk_conversaciones").select("canal_id").ilike("canal_id", `%${tel}`).limit(1);
          canal = cv?.[0]?.canal_id || null;
        }
        const { data: conv } = canal ? await sb.from("mk_conversaciones").select("canal_id,nombre,telefono").eq("canal_id", canal).maybeSingle() : { data: null };
        resultados.push({
          id, canal_id: conv?.canal_id || canal, nombre: conv?.nombre || c?.cliente_nombre || env.nombre || null,
          total: c?.total ?? null, pagada: !!c?.pagada, aviso_transferencia: !!c?.transferencia_aviso_en,
          tel_envio: tel || null, existe_chat: !!conv,
        });
      }
      return j({ resultados });
    }
    if (q === "conversaciones") {
      // Período: ?dias=7|30|90|365; 0 = todo (hasta 1000 conversaciones). Por omisión 45.
      const diasParam = Number(url.searchParams.get("dias") ?? 45);
      const dias = Number.isFinite(diasParam) && diasParam >= 0 ? diasParam : 45;
      const desde = new Date(dias ? Date.now() - dias * 86400_000 : 0).toISOString();
      // "¿Cambió algo?" (28-oct-2026): el panel pregunta cada 10 s; antes bajaba la lista entera (~130 KB)
      // aunque nada hubiera cambiado. La marca junta lo último de cada fuente; si es la misma, no se manda nada.
      const previa = url.searchParams.get("marca");
      const pedirMarca = () => Promise.all([
        sb.from("mk_conversaciones").select("actualizada").order("actualizada", { ascending: false }).limit(1),
        sb.from("mk_pendientes").select("id").order("id", { ascending: false }).limit(1),
        sb.from("ordenes_web").select("fecha_pago").not("fecha_pago", "is", null).order("fecha_pago", { ascending: false }).limit(1),
        sb.from("cotizaciones").select("transferencia_aviso_en").not("transferencia_aviso_en", "is", null).order("transferencia_aviso_en", { ascending: false }).limit(1),
        sb.from("cotizaciones").select("apartado_en").not("apartado_en", "is", null).order("apartado_en", { ascending: false }).limit(1),
        sb.from("mk_pendientes").select("id", { count: "exact", head: true }),
      ]);
      const armarMarca = ([{ data: mc }, { data: mp }, { data: mo }, { data: mt }, { data: ma }, { count: nPend }]: Awaited<ReturnType<typeof pedirMarca>>) =>
        [dias, mc?.[0]?.actualizada, mp?.[0]?.id, nPend, mo?.[0]?.fecha_pago, mt?.[0]?.transferencia_aviso_en, ma?.[0]?.apartado_en].join("|");
      // `etiquetas` es de sql/02 del bot: si todavía no se corre, se lee sin ella.
      const campos = "canal_id,canal,nombre,telefono,estado,cotizacion_id,lote_id,ultimo_cliente_en,ultimo_bot_en,origen,creada,resumen->noInteresadaEn,resumen->pidioTiempo,resumen->interes,resumen->escalacion,resumen->comprobante,resumen->plantillasSugeridas";
      type FilaConv = { canal_id: string; canal: string; nombre: string | null; telefono: string | null; estado: string; cotizacion_id: string | null; lote_id: string | null; ultimo_cliente_en: string | null; ultimo_bot_en: string | null; origen: string | null; creada: string | null; noInteresadaEn: unknown; pidioTiempo: unknown; interes: unknown; escalacion: unknown; comprobante: unknown; etiquetas?: string[] | null };
      const leerConvs = async (): Promise<{ data: FilaConv[] | null }> => {
        const q1 = await sb.from("mk_conversaciones").select(campos + ",etiquetas").gte("actualizada", desde).order("ultimo_cliente_en", { ascending: false, nullsFirst: false }).limit(dias ? 500 : 1000);
        if (!q1.error || !faltaColumna(q1.error.message)) return { data: q1.data as unknown as FilaConv[] | null };
        const q2 = await sb.from("mk_conversaciones").select(campos).gte("actualizada", desde).order("ultimo_cliente_en", { ascending: false, nullsFirst: false }).limit(dias ? 500 : 1000);
        return { data: q2.data as unknown as FilaConv[] | null };
      };
      const pedirLista = () => Promise.all([
        leerConvs(),
        sb.from("mk_pendientes").select("id,canal_id,texto,adjunto,creado").order("id"),
        sb.from("mk_config").select("valor").eq("clave", "modo").maybeSingle(),
      ]);
      // Sin marca previa (al abrir) la lista se necesita sí o sí: todo sale a la vez en vez de en fila (21-dic-2026).
      const comprasP = previa ? null : comprasPorTelefono(sb);
      comprasP?.catch(() => {});
      const adelantada = previa ? null : pedirLista();
      adelantada?.catch(() => {});
      const marca = armarMarca(await pedirMarca());
      if (previa === marca) return j({ sinCambios: true, marca });
      const [{ data: conv }, { data: pend }, { data: modo }] = await (adelantada ?? pedirLista());
      const lista = conv || [];
      const ids = lista.map((c) => c.cotizacion_id).filter(Boolean) as string[];
      // Última acción del equipo en las escaladas: escribirle (por=alan), tomar el control o marcarla atendida.
      const escaladas = lista.filter((c) => c.estado === "escalada").map((c) => c.canal_id);
      const [{ data: cots }, compras, { data: acciones }] = await Promise.all([
        ids.length ? sb.from("cotizaciones").select("id,pagada,apartado_monto,apartado_pago_id,transferencia_aviso_en,total,creada_en").in("id", ids) : Promise.resolve({ data: [] as Record<string, unknown>[] }),
        comprasP ?? comprasPorTelefono(sb),
        escaladas.length
          ? sb.from("mk_mensajes").select("canal_id,creado,por,tipo,texto").in("canal_id", escaladas).or("por.eq.alan,tipo.eq.evento").gte("creado", desde).order("creado", { ascending: false }).limit(1500)
          : Promise.resolve({ data: [] as Record<string, unknown>[] }),
      ]);
      const ultimaAccion = new Map<string, string>();
      for (const m of (acciones || []) as { canal_id: string; creado: string; por: string; tipo: string; texto: string | null }[]) {
        const esEquipo = m.por === "alan" || (m.tipo === "evento" && /^(🙋|👌|🔒)/u.test(m.texto || ""));
        if (esEquipo && !ultimaAccion.has(m.canal_id)) ultimaAccion.set(m.canal_id, m.creado);
      }
      const cotPorId = new Map((cots || []).map((x) => [String(x.id), x as Record<string, unknown>]));
      const enriquecidas = lista.map((c) => {
        const cp = compras.get(tel10(c.telefono));
        const cot = c.cotizacion_id ? cotPorId.get(String(c.cotizacion_id)) || null : null;
        const etapa = etapaDe(c, cot, cp?.n ?? 0, ultimaAccion.get(c.canal_id) || null, cp?.ultima ?? 0);
        // Sin el resumen completo en la lista: solo lo que la tarjeta usa.
        const { escalacion, comprobante, plantillasSugeridas, noInteresadaEn, pidioTiempo, interes, ...resto } = c as Record<string, unknown> & { canal_id: string; creada?: string | null; cotizacion_id?: string | null };
        void comprobante; void noInteresadaEn; void pidioTiempo; void interes; // solo sirven para calcular la etapa
        return {
          ...resto, etapa,
          compras: cp?.n ?? 0, total_compras: cp?.total ?? 0,
          monto: cot ? Number(cot.total) || 0 : null, pagada: Boolean(cot?.pagada), apartado: Number(cot?.apartado_monto) || 0,
          // (17-dic-2026) Plantillas que ya no salen solas: el equipo las manda con botón.
          plantillas_pendientes: Array.isArray(plantillasSugeridas) ? (plantillasSugeridas as { clave: string }[]).map((x) => x.clave) : [],
          motivo_escalacion: (escalacion as { motivo?: string } | null)?.motivo ?? null,
          // Aviso abierto con el bot atendiendo (no es escalada). Los proveedores no cuentan: no hay clienta esperando.
          aviso_abierto: c.estado === "bot" && (escalacion as { abierta?: boolean; motivo?: string } | null)?.abierta && (escalacion as { motivo?: string }).motivo !== "no-clienta" ? (escalacion as { motivo?: string }).motivo ?? null : null,
        };
      });
      // Indicadores del período (las ventas salen de TODAS las órdenes pagadas del sitio, con o sin chat).
      const desdeMs = Date.parse(desde);
      let ventas = 0, nVentas = 0;
      for (const cp of compras.values()) for (const d of cp.detalle) if (d.fecha >= desdeMs) { ventas += d.total; nVentas++; }
      const cuenta = (et: string) => enriquecidas.filter((x) => x.etapa === et).length;
      const kpis = {
        dias, conversaciones: enriquecidas.length,
        nuevas: enriquecidas.filter((x) => String(x.creada || "") >= desde).length,
        cotizadas: enriquecidas.filter((x) => x.cotizacion_id).length,
        apartadas: enriquecidas.filter((x) => x.apartado > 0 && !x.pagada).length,
        pagadas: enriquecidas.filter((x) => x.pagada).length,
        sin_atender: cuenta("sin_atender"), por_confirmar: cuenta("por_confirmar"),
        ventas, n_ventas: nVentas, ticket: nVentas ? Math.round(ventas / nVentas) : 0,
      };
      return j({ conversaciones: enriquecidas, pendientes: pend || [], modo: modo?.valor || "copiloto", kpis, marca });
    }
    if (q === "mensajes") {
      const canal = url.searchParams.get("canal") || "";
      if (!canal) return j({ error: "Falta canal" }, 400);
      // Todo sale a la vez; solo lo que depende de la conversación (cotizaciones del sitio, lote, ficha) espera a ella,
      // sin esperar también a los mensajes.
      const convP = sb.from("mk_conversaciones").select("*").eq("canal_id", canal).maybeSingle();
      const cbsP = sb.from("mk_cotizaciones").select("id,lote_id,total,link,creada,seguimientos,cerrada").eq("canal_id", canal).order("creada", { ascending: false }).limit(10);
      const dependen = async () => {
        const [{ data: conv }, { data: cbs }] = await Promise.all([convP, cbsP]);
        const t = tel10(conv?.telefono);
        const idsCot = [...new Set([...(cbs || []).map((c) => c.id), ...(conv?.cotizacion_id ? [conv.cotizacion_id] : [])])];
        const [{ data: sitioCots }, { data: lote }, { data: fichas }] = await Promise.all([
          idsCot.length ? sb.from("cotizaciones").select("id,total,vistas,pago_click_en,pagada,orden_id,transferencia_aviso_en,apartado_monto,apartado_pago_id,envio_paqueteria,cliente_nombre").in("id", idsCot) : Promise.resolve({ data: [] as Record<string, unknown>[] }),
          conv?.lote_id ? sb.from("mk_lotes").select("id,nombre,piezas,precio,estado,fotos,apartado_hasta").eq("id", conv.lote_id).maybeSingle() : Promise.resolve({ data: null }),
          sb.from("mk_clientes").select("clave,nombre,telefono,email,calle,numero,colonia,cp,municipio,estado,referencias,notas,actualizada").or(`clave.eq.${t || "x"},clave.eq.${canal}`).limit(2),
        ]);
        return { conv, cbs, t, sitioCots, lote, fichas };
      };
      const [{ data: msgs }, { conv, cbs, t, sitioCots, lote, fichas }, compras, { data: progCfg }] = await Promise.all([
        sb.from("mk_mensajes").select("id,direccion,tipo,texto,media,por,creado,ext_id").eq("canal_id", canal).order("creado", { ascending: false }).limit(150),
        dependen(),
        comprasPorTelefono(sb),
        // (Bloque 2) Mensajes programados por el equipo: viven en mk_config.programados (los manda el bot).
        sb.from("mk_config").select("valor").eq("clave", "programados").maybeSingle(),
      ]);
      type Prog = { id: string; en: string; canalId: string; usuario: string; textos: string[]; indicacion?: string | null; estado: string; nota?: string; hecho?: string };
      const programados = ((progCfg?.valor as Prog[] | null) || [])
        .filter((p) => p.canalId === canal && (p.estado === "pendiente" || Date.now() - Date.parse(p.hecho || p.en) < 3 * 86400_000))
        .sort((a, b) => a.en.localeCompare(b.en))
        .slice(-10);
      const cp = compras.get(t);
      const sitioPorId = new Map((sitioCots || []).map((c) => [String(c.id), c]));
      const cotizacion = conv?.cotizacion_id ? sitioPorId.get(String(conv.cotizacion_id)) || null : null;
      const cotizaciones = (cbs || []).map((c) => ({ ...c, sitio: sitioPorId.get(c.id) || null }));
      // La clave de la ficha: el teléfono si lo hay (así la encuentra el bot), si no el canal.
      // Si hay dos (teléfono y canal) se juntan: manda la más reciente y la otra rellena lo vacío. Antes se leía solo
      // la del teléfono, aunque estuviera vacía y la dirección estuviera en la otra (17-dic-2026, cotización H6F9CE).
      const orden = [...(fichas || [])].sort((a, b) => String(b.actualizada || "").localeCompare(String(a.actualizada || "")));
      const ficha = orden.length
        ? Object.fromEntries(Object.entries(orden[0]).map(([k, v]) => [k, v || (orden[1] as Record<string, unknown> | undefined)?.[k] || null]))
        : null;
      return j({ mensajes: (msgs || []).reverse(), conversacion: conv, cotizacion, lote, clienta: ficha, claveFicha: t.length === 10 ? t : canal, cotizaciones, programados, compras: cp ? { n: cp.n, total: cp.total, ultima: cp.ultima, detalle: cp.detalle.slice(0, 10) } : null });
    }
    if (q === "clientes") {
      const [compras, { data: fichas }, { data: convs }] = await Promise.all([
        comprasPorTelefono(sb),
        sb.from("mk_clientes").select("clave,nombre,telefono,email,municipio,estado,notas,actualizada").order("actualizada", { ascending: false }).limit(500),
        sb.from("mk_conversaciones").select("canal_id,nombre,telefono,ultimo_cliente_en").limit(1000),
      ]);
      type Detalle = { total: number; fecha: number; que: string };
      const porTel = new Map<string, { telefono: string; nombre: string | null; ciudad: string | null; notas: string | null; canal_id: string | null; ultimo_contacto: string | null; compras: number; total: number; ultima: number; primera: number; detalle: Detalle[] }>();
      const toma = (tel: string) => {
        if (!porTel.has(tel)) porTel.set(tel, { telefono: tel, nombre: null, ciudad: null, notas: null, canal_id: null, ultimo_contacto: null, compras: 0, total: 0, ultima: 0, primera: 0, detalle: [] });
        return porTel.get(tel)!;
      };
      for (const f of fichas || []) {
        const tel = tel10(f.telefono) || tel10(f.clave);
        if (tel.length !== 10) continue;
        const x = toma(tel);
        x.nombre ||= f.nombre; x.notas ||= f.notas; x.ciudad ||= [f.municipio, f.estado].filter(Boolean).join(", ") || null;
      }
      for (const c of convs || []) {
        const tel = tel10(c.telefono);
        if (tel.length !== 10) continue;
        const x = toma(tel);
        x.nombre ||= c.nombre; x.canal_id ||= c.canal_id;
        if ((c.ultimo_cliente_en || "") > (x.ultimo_contacto || "")) x.ultimo_contacto = c.ultimo_cliente_en;
      }
      for (const [tel, cp] of compras) {
        const x = toma(tel);
        x.nombre ||= cp.nombre; x.compras = cp.n; x.total = cp.total; x.ultima = cp.ultima;
        x.detalle = [...cp.detalle].sort((a, b) => b.fecha - a.fecha).slice(0, 20);
        x.primera = cp.detalle.reduce((m, d) => (d.fecha && (!m || d.fecha < m) ? d.fecha : m), 0);
      }
      const clientes = [...porTel.values()].sort((a, b) => b.compras - a.compras || (b.ultimo_contacto || "").localeCompare(a.ultimo_contacto || ""));
      return j({ clientes });
    }
    if (q === "config") {
      // Ajustes del panel (los escribe el bot por la acción "config"; aquí solo se leen).
      // Gasto de IA del día (lo lleva el bot en mk_config "gasto_ia:AAAA-MM-DD", fecha de México) y su tope.
      const claveGasto = `gasto_ia:${new Date().toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" })}`;
      const { data } = await sb.from("mk_config").select("clave,valor").in("clave", ["modo", "respuestas_rapidas", "etiquetas", "estilo", "reglas", "reglas_propuestas", "correcciones", "tope_ia_usd", "recompra_dias", claveGasto]);
      const cfg = new Map((data || []).map((r) => [r.clave as string, r.valor as unknown]));
      const etiquetas = (cfg.get("etiquetas") as typeof ETIQUETAS_DEFAULT | undefined) ?? ETIQUETAS_DEFAULT;
      const { error: sinCol } = await sb.from("mk_conversaciones").select("etiquetas").limit(1);
      return j({
        modo: cfg.get("modo") || "copiloto",
        respuestas_rapidas: (cfg.get("respuestas_rapidas") as typeof RAPIDAS_DEFAULT | undefined) ?? RAPIDAS_DEFAULT,
        etiquetas: etiquetas.some((e) => e.id === "prueba") ? etiquetas : [...etiquetas, ETIQUETA_PRUEBA],
        etiquetas_listas: !sinCol,
        estilo: { instrucciones: String((cfg.get("estilo") as { instrucciones?: string } | undefined)?.instrucciones ?? "") },
        reglas: (cfg.get("reglas") as string[] | undefined) ?? [],
        reglas_propuestas: (cfg.get("reglas_propuestas") as string[] | undefined) ?? [],
        correcciones: ((cfg.get("correcciones") as unknown[] | undefined) ?? []).length,
        bot_secret: Boolean(process.env.BOT_SECRET),
        // Sin valor guardado, el bot usa 15 USD (MK_TOPE_IA_USD en Railway).
        tope_ia_usd: Number(cfg.get("tope_ia_usd") ?? 15),
        // (Bloque 2) Días tras una compra para invitar a ver lotes nuevos; null = lo de Railway (30).
        recompra_dias: cfg.get("recompra_dias") == null ? null : Number(cfg.get("recompra_dias")),
        gasto_ia_hoy: {
          usd: Number((cfg.get(claveGasto) as { usd?: number } | undefined)?.usd ?? 0),
          llamadas: Number((cfg.get(claveGasto) as { llamadas?: number } | undefined)?.llamadas ?? 0),
        },
      });
    }
    if (q === "lotes") {
      const { data } = await sb.from("mk_lotes").select("*").order("creado_en", { ascending: false }).limit(300);
      return j({ lotes: data || [] });
    }
    if (q === "cotizaciones") {
      const desde = new Date(Date.now() - 45 * 86400_000).toISOString();
      const { data: cb } = await sb.from("mk_cotizaciones").select("*").gte("creada", desde).order("creada", { ascending: false }).limit(200);
      const ids = (cb || []).map((c) => c.id);
      const campos = "id,cliente_nombre,total,vistas,pago_click_en,pagada,orden_id,transferencia_aviso_en,apartado_monto,apartado_pago_id,envio,creada_en,creada_por,lote_id";
      const [{ data: sitio }, { data: web }] = await Promise.all([
        ids.length ? sb.from("cotizaciones").select(campos).in("id", ids) : Promise.resolve({ data: [] as Record<string, unknown>[] }),
        // (23-nov-2026) Las del carrito de la página (sin pasarela) también se cobran aquí.
        sb.from("cotizaciones").select(campos).eq("creada_por", "web").gte("creada_en", Date.now() - 45 * 86400_000).order("creada_en", { ascending: false }).limit(200),
      ]);
      const porId = new Map((sitio || []).map((c) => [c.id, c]));
      const delBot = (cb || []).map((c) => ({ ...c, sitio: porId.get(c.id) || null }));
      const yaEstan = new Set(delBot.map((c) => c.id));
      const deLaWeb = (web || []).filter((c) => !yaEstan.has(String(c.id))).map((c) => ({
        id: String(c.id), canal_id: "", lote_id: (c.lote_id as string) || null, total: Number(c.total) || 0, link: null,
        creada: new Date(Number(c.creada_en) || Date.now()).toISOString(), seguimientos: 0, cerrada: false, web: true, sitio: c,
      }));
      const todas = [...delBot, ...deLaWeb].sort((a, b) => Date.parse(String(b.creada)) - Date.parse(String(a.creada)));
      return j({ cotizaciones: todas });
    }
    return j({ error: "q desconocida" }, 400);
  } catch (e) {
    return j({ error: (e as Error).message }, 500);
  }
}

// Acciones que necesitan al bot vivo → se reenvían al servicio en Railway.
const BOT_URL = (process.env.BOT_URL || "https://makeup-bot-production.up.railway.app").replace(/\/$/, "");

export async function POST(req: Request) {
  const u = await usuario(req);
  if (!u) return j({ error: "Sesión no válida" }, 401);
  // Adjunto desde el panel: se sube a Storage (bucket público lotes-fotos/panel) y se devuelve la URL.
  if ((req.headers.get("content-type") || "").includes("multipart/form-data")) {
    try {
      const form = await req.formData();
      const f = form.get("archivo");
      if (!(f instanceof File)) return j({ error: "Falta el archivo" }, 400);
      const esPdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
      if (!esPdf && !/^image\/(jpeg|png|webp)$/.test(f.type)) return j({ error: "Solo imágenes JPG, PNG o WebP, o PDF" }, 415);
      if (f.size > 8 * 1024 * 1024) return j({ error: "El archivo pesa más de 8 MB" }, 413);
      const ext = esPdf ? "pdf" : f.type === "image/png" ? "png" : f.type === "image/webp" ? "webp" : "jpg";
      // Las guías traen la dirección de la clienta: el nombre no se puede adivinar aunque el bucket sea público.
      const ruta = `panel/${Date.now()}-${randomUUID()}.${ext}`;
      const sb = createAdminSupabase();
      const { error } = await sb.storage.from("lotes-fotos").upload(ruta, Buffer.from(await f.arrayBuffer()), { contentType: esPdf ? "application/pdf" : f.type, upsert: false });
      if (error) return j({ error: "No se pudo subir: " + error.message }, 500);
      return j({ ok: true, url: sb.storage.from("lotes-fotos").getPublicUrl(ruta).data.publicUrl });
    } catch (e) {
      return j({ error: (e as Error).message }, 500);
    }
  }
  let body: { accion?: string } & Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return j({ error: "JSON inválido" }, 400);
  }
  const accion = String(body.accion || "");
  if (accion === "cliente") {
    const tel = tel10(body.telefonoConv);
    const canal = String(body.canalId || "");
    const clave = tel.length === 10 ? tel : canal;
    if (!clave) return j({ error: "Falta teléfono o canal" }, 400);
    const datos = (body.datos || {}) as Record<string, unknown>;
    const fila: Record<string, unknown> = { actualizada: new Date().toISOString() };
    for (const k of CAMPOS_CLIENTA) {
      if (!(k in datos)) continue;
      const v = String(datos[k] ?? "").trim().slice(0, 300);
      fila[k] = k === "cp" ? v.replace(/\D/g, "").slice(0, 5) || null : v || null;
    }
    const sb = createAdminSupabase();
    const { data: previa } = await sb.from("mk_clientes").select("clave").eq("clave", clave).maybeSingle();
    const { error } = previa
      ? await sb.from("mk_clientes").update(fila).eq("clave", clave)
      : await sb.from("mk_clientes").insert({ clave, canal_ids: canal ? [canal] : [], ...fila, telefono: fila.telefono ?? (tel.length === 10 ? tel : null) });
    if (error) return j({ error: error.message }, 500);
    return j({ ok: true });
  }
  if (accion === "nota") {
    const tel = tel10(body.telefono);
    const canal = String(body.canalId || "");
    const clave = tel.length === 10 ? tel : canal;
    if (!clave) return j({ error: "Falta teléfono o canal" }, 400);
    const sb = createAdminSupabase();
    const notas = String(body.notas ?? "").slice(0, 2000);
    const { data: previa } = await sb.from("mk_clientes").select("clave,canal_ids").eq("clave", clave).maybeSingle();
    const ahora = new Date().toISOString();
    const { error } = previa
      ? await sb.from("mk_clientes").update({ notas, actualizada: ahora }).eq("clave", clave)
      : await sb.from("mk_clientes").insert({ clave, telefono: tel.length === 10 ? tel : null, nombre: body.nombre ? String(body.nombre) : null, notas, canal_ids: canal ? [canal] : [], actualizada: ahora });
    if (error) return j({ error: error.message }, 500);
    return j({ ok: true });
  }
  const rutas: Record<string, string> = {
    enviar: "/admin/enviar", pendiente: "/admin/pendiente", estado: "/admin/estado", modo: "/admin/modo", lote: "/admin/lote", seguimiento: "/admin/seguimiento", saludo: "/admin/saludo", borrar: "/admin/borrar", atendida: "/admin/atendida", pago: "/admin/pago",
    // (23-nov-2026) Control del bot, etiquetas, plantillas y ajustes (modelo UVDTF).
    resuelto: "/admin/resuelto", reiniciar: "/admin/reiniciar", "borrar-prueba": "/admin/borrar-prueba", etiquetas: "/admin/etiquetas",
    config: "/admin/config", regla: "/admin/regla", "reglas-proponer": "/admin/reglas-proponer", reactivar: "/admin/reactivar",
    plantillas: "/admin/plantillas", plantilla: "/admin/plantilla", "plantilla-sugerida": "/admin/plantilla-sugerida", salud: "/admin/salud",
    // (2-dic-2026, Bloque 1) Spam: el bot no contesta ni avisa.
    ignorar: "/admin/ignorar",
    // (3-dic-2026, Bloque 2) Indicarle al bot, retomar con indicación, mensajes programados, avisos y collage.
    indicar: "/admin/indicar", retomar: "/admin/retomar", programar: "/admin/programar", "programado-cancelar": "/admin/programado-cancelar",
    "lote-nuevo": "/admin/lote-nuevo", "no-molestar": "/admin/no-molestar", collage: "/admin/collage",
    // (22-dic-2026) Llamadas: horarios con botones.
    cita: "/admin/cita",
  };
  const ruta = rutas[accion];
  if (!ruta) return j({ error: "acción desconocida" }, 400);
  if (!process.env.BOT_SECRET) return j({ error: "Falta BOT_SECRET en el servidor" }, 503);
  try {
    const r = await fetch(BOT_URL + ruta, {
      method: "POST",
      headers: { "content-type": "application/json", "x-bot-secret": process.env.BOT_SECRET },
      body: JSON.stringify({ ...body, por: "panel", usuario: u.email || u.id, autor: nombreDe(u.email) }),
      signal: AbortSignal.timeout(accion === "reglas-proponer" || accion === "reactivar" ? 55_000 : 30_000),
    });
    const txt = await r.text();
    let data: unknown = {};
    try {
      data = txt ? JSON.parse(txt) : {};
    } catch {
      data = { error: txt.slice(0, 200) };
    }
    return j(data, r.status);
  } catch (e) {
    return j({ error: "El bot no respondió: " + (e as Error).message }, 502);
  }
}
