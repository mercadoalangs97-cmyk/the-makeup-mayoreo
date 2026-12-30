import { Resend } from "resend";
import { fmx, WPP } from "./lotes";
import { SITE_URL } from "./site";
import { DIAS_ENVIO, proximaSalida } from "./diasEnvio";
import { ligaFactura } from "./factura";

// Remitente (debe ser del dominio verificado en Resend)
export const EMAIL_NEGOCIO = "ventas@themakeup.com.mx";
// A dónde llega el aviso interno de "¡Nueva venta!" (buzón Titan ventas@).
export const EMAIL_AVISOS =
  process.env.EMAIL_AVISOS_VENTAS || EMAIL_NEGOCIO;

export function emailConfigurado(): boolean {
  const k = process.env.RESEND_API_KEY || "";
  return k.startsWith("re_") && !k.includes("PEGA-AQUI");
}

type ItemOrden = {
  tipo: "producto" | "lote";
  ref: string;
  nombre: string;
  precio: number;
  qty: number;
  piezas?: number;
  foto?: string | null;
};
type Envio = {
  entrega_mano?: { lugar?: string } | null; // se le entrega en persona, sin paquetería
  nombre?: string; telefono?: string; email?: string; calle?: string;
  numero?: string; colonia?: string; cp?: string; ciudad?: string;
  estado?: string; referencias?: string;
  costo_cobrado?: number; // envío cobrado al cliente (0 = gratis)
  modo?: "amarea" | "coordinar"; // amarea = tarifa fija/gratis; coordinar = lotes
  cotizacion?: string;
  // (18-dic-2026) Factura pedida: IVA cobrado y, con tarjeta, la comisión de ese IVA.
  factura?: { pedida?: boolean; iva?: number; recargo_tarjeta?: number } | false;
};
export type OrdenCorreo = {
  id: string;
  items: ItemOrden[];
  total: number;
  envio: Envio | null;
  cliente: string | null;
  email: string | null;
  mp_fee?: number | null;
  mp_neto?: number | null;
};

const C = {
  charcoal: "#2C2420", rose: "#C9807A", roseDk: "#9E5550", gold: "#C9A96E",
  goldLt: "#E8D5A8", cream: "#FAF6F0", text: "#3A2E2A", muted: "#8A7068",
  border: "#ece3d6",
};

function pedidoNum(id: string): string {
  return "#" + id.slice(0, 8).toUpperCase();
}

// Fila de producto con foto + texto (nombre/precio en texto por si bloquean imágenes)
function filaItem(it: ItemOrden): string {
  const img = it.foto
    ? `<img src="${it.foto}" width="56" height="56" alt="${it.nombre}" style="display:block;width:56px;height:56px;border-radius:8px;object-fit:cover;background:#fff;border:1px solid ${C.border}">`
    : `<div style="width:56px;height:56px;border-radius:8px;background:${C.cream};text-align:center;line-height:56px;font-size:24px">💄</div>`;
  return `
  <tr>
    <td style="padding:10px 0;border-bottom:1px solid ${C.border};width:56px;vertical-align:top">${img}</td>
    <td style="padding:10px 12px;border-bottom:1px solid ${C.border};vertical-align:top;color:${C.text};font-size:14px;line-height:1.4">
      ${it.nombre}${it.tipo === "lote" ? ` <span style="color:${C.roseDk}">(lote)</span>` : ""}
      <br><span style="color:${C.muted};font-size:12px">Cantidad: ${it.qty} · ${fmx(it.precio)} c/u</span>
    </td>
    <td style="padding:10px 0;border-bottom:1px solid ${C.border};text-align:right;vertical-align:top;color:${C.charcoal};font-size:14px;font-weight:bold;white-space:nowrap">
      ${fmx(it.precio * it.qty)}
    </td>
  </tr>`;
}

function tablaItems(items: ItemOrden[]): string {
  return `<table role="presentation" style="width:100%;border-collapse:collapse">${items
    .map(filaItem)
    .join("")}</table>`;
}

function bloqueEnvio(e: Envio | null): string {
  if (!e) return "";
  const dir = e.entrega_mano?.lugar ? `Entrega en persona: ${e.entrega_mano.lugar}` : [
    `${e.calle || ""} ${e.numero || ""}`.trim(), e.colonia,
    e.cp ? `C.P. ${e.cp}` : "", e.ciudad, e.estado,
  ].filter(Boolean).join(", ");
  return `
    <p style="margin:6px 0;color:${C.text};font-size:14px;line-height:1.6">
      <b>${e.nombre || ""}</b><br>
      📱 ${e.telefono || "-"}<br>
      📍 ${dir}${e.referencias ? `<br><span style="color:${C.muted}">Referencias: ${e.referencias}</span>` : ""}
    </p>`;
}

function envoltura(marca: string, titulo: string, sub: string, cuerpo: string): string {
  return `
  <div style="background:${C.cream};padding:24px 12px;font-family:Helvetica,Arial,sans-serif">
    <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:14px;overflow:hidden;border:1px solid ${C.border}">
      <div style="background:${C.charcoal};padding:22px 24px">
        <div style="color:${C.gold};font-size:22px;font-weight:bold;letter-spacing:2px">${marca}</div>
      </div>
      <div style="padding:24px">
        <h1 style="color:${C.charcoal};font-size:22px;margin:0 0 4px">${titulo}</h1>
        <p style="color:${C.muted};font-size:13px;margin:0 0 18px">${sub}</p>
        ${cuerpo}
      </div>
      <div style="background:${C.cream};padding:16px 24px;color:${C.muted};font-size:12px;text-align:center;line-height:1.6">
        The Makeup Mayoreo CDMX · Pago por transferencia o depósito en OXXO<br>
        ¿Dudas? WhatsApp <a href="https://wa.me/${WPP}" style="color:${C.roseDk}">+52 56 5814 6140</a>
      </div>
    </div>
  </div>`;
}

function totalRow(label: string, valor: string, fuerte = false): string {
  return `<tr>
    <td style="padding:6px 0 0;color:${C.muted};font-size:${fuerte ? 15 : 13}px">${label}</td>
    <td style="padding:6px 0 0;text-align:right;color:${C.charcoal};font-size:${fuerte ? 20 : 13}px;font-weight:${fuerte ? "bold" : "normal"}">${valor}</td>
  </tr>`;
}

// HTML del correo al CLIENTE
export function htmlCliente(o: OrdenCorreo): string {
  const marca = o.items.some((i) => i.tipo === "lote") ? "The Makeup Mayoreo" : "AMARÉA";
  const nombre = o.cliente || o.envio?.nombre || "";
  const coordinar = o.envio?.modo === "coordinar";
  const envioCobrado = o.envio?.costo_cobrado ?? 0;
  const fac = o.envio?.factura && o.envio.factura.pedida ? o.envio.factura : null;
  const ivaFac = Number(fac?.iva) || 0, recargoFac = Number(fac?.recargo_tarjeta) || 0;
  const granTotal = Math.round((o.total + (coordinar ? 0 : envioCobrado) + ivaFac + recargoFac) * 100) / 100;
  const filaEnvio = coordinar
    ? totalRow("Envío", "Se coordina por WhatsApp")
    : totalRow("Envío", envioCobrado === 0 ? (o.envio?.entrega_mano?.lugar ? "Entrega en persona" : "Gratis") : fmx(envioCobrado));
  const filasFactura = fac
    ? totalRow("IVA 16 % (factura)", fmx(ivaFac)) + (recargoFac > 0 ? totalRow("Comisión bancaria del IVA", fmx(recargoFac)) : "")
    : "";
  const liga = fac && o.envio?.cotizacion ? ligaFactura(SITE_URL, o.envio.cotizacion) : null;
  const bloqueFactura = liga
    ? `<p style="text-align:center;margin:18px 0 0"><a href="${liga}" style="display:inline-block;background:${C.charcoal};color:#fff;text-decoration:none;padding:12px 24px;border-radius:999px;font-size:14px;font-weight:bold">🧾 Generar mi factura</a></p>
    <p style="color:${C.muted};font-size:12.5px;text-align:center;margin:6px 0 0">Tú misma la generas con tus datos fiscales, dentro del mes de tu compra.</p>`
    : "";
  const mensajeEnvio = o.envio?.entrega_mano?.lugar
    ? `🤝 <b>Te lo entregamos en persona en ${o.envio.entrega_mano.lugar}</b>. Te escribimos por WhatsApp para confirmar día y hora.`
    : coordinar
    ? `📲 <b>Te contactaremos por WhatsApp</b> para coordinar el envío y su costo. Si algún dato de arriba está mal, respóndenos este correo.`
    : `📦 <b>Tu pedido sale ${proximaSalida().etiqueta}</b> (hacemos envíos ${DIAS_ENVIO}). Te avisaremos por WhatsApp con tu número de guía. Si algún dato de arriba está mal, respóndenos este correo.`;
  const cuerpo = `
    <p style="color:${C.text};font-size:15px;margin:0 0 16px">¡Hola ${nombre}! Recibimos tu pago y tu pedido está confirmado. 💄</p>
    ${tablaItems(o.items)}
    <table role="presentation" style="width:100%;border-collapse:collapse;margin-top:6px">
      ${totalRow("Subtotal", fmx(o.total))}
      ${filaEnvio}
      ${filasFactura}
      ${totalRow("Total pagado", fmx(granTotal), true)}
    </table>
    ${bloqueFactura}
    <h3 style="color:${C.charcoal};font-size:15px;margin:22px 0 6px">${o.envio?.entrega_mano?.lugar ? "🤝 Tu entrega" : "📦 Tus datos de envío"}</h3>
    ${bloqueEnvio(o.envio)}
    <p style="color:${C.text};font-size:14px;margin:16px 0 0;background:${C.cream};padding:12px 14px;border-radius:10px">
      ${mensajeEnvio}
    </p>
    <p style="text-align:center;margin:20px 0 0">
      <a href="https://wa.me/${WPP}" style="display:inline-block;background:#1DA851;color:#fff;text-decoration:none;padding:12px 24px;border-radius:999px;font-size:14px;font-weight:bold">Escríbenos por WhatsApp</a>
    </p>`;
  return envoltura(marca, "¡Gracias por tu compra!", `Pedido ${pedidoNum(o.id)}`, cuerpo);
}

// HTML del correo al NEGOCIO
export function htmlNegocio(o: OrdenCorreo): string {
  const hayLote = o.items.some((i) => i.tipo === "lote");
  const marca = hayLote ? "The Makeup Mayoreo" : "AMARÉA";
  const coordinar = o.envio?.modo === "coordinar";
  const envioCobrado = o.envio?.costo_cobrado ?? 0;
  const filaEnvio = coordinar
    ? totalRow("Envío", "Coordinar por WhatsApp")
    : totalRow("Envío cobrado", envioCobrado === 0 ? (o.envio?.entrega_mano?.lugar ? "Entrega en persona" : "Gratis") : fmx(envioCobrado));
  const cuerpo = `
    <p style="color:${C.text};font-size:15px;margin:0 0 16px">Entró una venta web. Prepárala para envío:</p>
    ${tablaItems(o.items)}
    <table role="presentation" style="width:100%;border-collapse:collapse;margin-top:6px">
      ${totalRow("Productos", fmx(o.total))}
      ${filaEnvio}
      ${o.envio?.factura && o.envio.factura.pedida ? totalRow("🧾 Pidió factura · IVA", fmx(Number(o.envio.factura.iva) || 0)) + (Number(o.envio.factura.recargo_tarjeta) > 0 ? totalRow("Comisión del IVA (tarjeta)", fmx(Number(o.envio.factura.recargo_tarjeta))) : "") : ""}
      ${o.mp_fee != null ? totalRow("Comisión de la pasarela", "− " + fmx(o.mp_fee)) : ""}
      ${o.mp_neto != null ? totalRow("Neto recibido", fmx(o.mp_neto), true) : ""}
    </table>
    <h3 style="color:${C.charcoal};font-size:15px;margin:22px 0 6px">${o.envio?.entrega_mano?.lugar ? "🤝 Entregar en mano (sin guía)" : "📦 Enviar a"}</h3>
    ${bloqueEnvio(o.envio)}
    ${hayLote ? `<p style="color:${C.roseDk};font-size:14px;background:#fbeeec;padding:12px 14px;border-radius:10px;margin-top:14px">⚠️ Incluye lote(s): requiere preparación manual y descuento de inventario desde el panel.</p>` : ""}
    <p style="color:${C.muted};font-size:12px;margin-top:16px">Orden ${o.id}</p>`;
  return envoltura(marca, "🛍️ ¡Nueva venta!", `Pedido ${pedidoNum(o.id)} · ${fmx(o.total)}`, cuerpo);
}

export async function enviarCorreosVenta(o: OrdenCorreo): Promise<void> {
  if (!emailConfigurado()) {
    console.log("[email] RESEND_API_KEY no configurada; se omite el envío.");
    return;
  }
  const resend = new Resend(process.env.RESEND_API_KEY);
  const marca = o.items.some((i) => i.tipo === "lote") ? "The Makeup Mayoreo" : "AMARÉA";
  const from = `${marca} <${EMAIL_NEGOCIO}>`;

  if (o.email) {
    try {
      await resend.emails.send({
        from, to: o.email,
        subject: `Confirmación de tu pedido ${pedidoNum(o.id)} · ${marca}`,
        html: htmlCliente(o),
      });
    } catch (err) {
      console.error("[email] cliente falló:", err);
    }
  }
  try {
    await resend.emails.send({
      from, to: EMAIL_AVISOS, replyTo: o.email || undefined,
      subject: `🛍️ ¡Nueva venta! ${fmx(o.total)} · ${marca}`,
      html: htmlNegocio(o),
    });
  } catch (err) {
    console.error("[email] negocio falló:", err);
  }
}

// ---- Correo al CLIENTE cuando se genera la GUÍA (mejora B) ----
export type DatosGuia = {
  tracking: string;
  trackingUrl: string | null;
  paqueteria: string; // ej. "estafeta"
};

function htmlGuiaCliente(o: OrdenCorreo, g: DatosGuia): string {
  const marca = o.items.some((i) => i.tipo === "lote") ? "The Makeup Mayoreo" : "AMARÉA";
  const nombre = o.cliente || o.envio?.nombre || "";
  const paq = g.paqueteria ? g.paqueteria.charAt(0).toUpperCase() + g.paqueteria.slice(1) : "la paquetería";
  const botonRastreo = g.trackingUrl
    ? `<p style="text-align:center;margin:20px 0 4px">
         <a href="${g.trackingUrl}" style="display:inline-block;background:${C.charcoal};color:#fff;text-decoration:none;padding:12px 28px;border-radius:999px;font-size:14px;font-weight:bold">📍 Rastrear mi envío</a>
       </p>`
    : `<p style="text-align:center;color:${C.muted};font-size:13px;margin:16px 0 0">Rastrea tu envío en el sitio de ${paq} con tu número de guía.</p>`;
  const cuerpo = `
    <p style="color:${C.text};font-size:15px;margin:0 0 16px">¡Hola ${nombre}! Ya está lista la guía de tu pedido. El rastreo empieza a mostrar movimiento cuando la paquetería reciba tu paquete.</p>
    <table role="presentation" style="width:100%;border-collapse:collapse;background:${C.cream};border-radius:10px">
      <tr><td style="padding:14px 16px">
        <div style="color:${C.muted};font-size:12px">Paquetería</div>
        <div style="color:${C.charcoal};font-size:16px;font-weight:bold;margin-bottom:8px">${paq}</div>
        <div style="color:${C.muted};font-size:12px">Número de guía</div>
        <div style="color:${C.charcoal};font-size:16px;font-weight:bold;font-family:monospace">${g.tracking || "—"}</div>
      </td></tr>
    </table>
    ${botonRastreo}
    <h3 style="color:${C.charcoal};font-size:15px;margin:22px 0 6px">📦 Se envía a</h3>
    ${bloqueEnvio(o.envio)}
    <p style="text-align:center;color:${C.muted};font-size:12.5px;margin-top:16px">
      También puedes consultar tu pedido cuando quieras en
      <a href="${SITE_URL}/rastreo" style="color:${C.roseDk}">${SITE_URL.replace(/^https?:\/\//, "")}/rastreo</a>
      con tu número de pedido ${pedidoNum(o.id)} y tu correo.
    </p>
    <p style="color:${C.muted};font-size:12px;margin-top:10px">Si algún dato es incorrecto, respóndenos este correo lo antes posible.</p>`;
  return envoltura(marca, "📦 ¡Tu guía ya está lista!", `Pedido ${pedidoNum(o.id)}`, cuerpo);
}

// ---- Correo de SOLICITUD DE OPINIÓN (a los ~7 días de la compra) ----
// Pide la opinión por WhatsApp/correo. Con su autorización, esas opiniones
// REALES son las que después se publican en el sitio.
// Link a /opinar con el pedido y el nombre ya puestos: lo que se escribe ahí cae en `opiniones` y se
// puede publicar en el sitio (lo que mandan por WhatsApp no).
function linkOpinion(o: OrdenCorreo): string {
  const nombre = (o.cliente || o.envio?.nombre || "").trim().split(/\s+/)[0] || "";
  return `${SITE_URL}/opinar?p=${o.id.slice(0, 8).toUpperCase()}${nombre ? `&n=${encodeURIComponent(nombre)}` : ""}`;
}

function htmlResena(o: OrdenCorreo): string {
  const marca = o.items.some((i) => i.tipo === "lote") ? "The Makeup Mayoreo" : "AMARÉA";
  const nombre = o.cliente || o.envio?.nombre || "";
  const hayLote = o.items.some((i) => i.tipo === "lote");
  const cuerpo = `
    <p style="color:${C.text};font-size:15px;margin:0 0 16px">¡Hola ${nombre}! Hace unos días recibiste tu pedido ${pedidoNum(o.id)} y nos encantaría saber cómo te fue. 💬</p>
    <p style="color:${C.text};font-size:14px;margin:0 0 18px">
      ¿Nos regalas <b>una o dos líneas</b> contándonos qué te pareció${hayLote ? " el lote y cómo te está yendo con tus ventas" : " el producto"}?
      Nos ayuda muchísimo y nos toma menos de un minuto.
    </p>
    <p style="text-align:center;margin:22px 0 6px">
      <a href="${linkOpinion(o)}" style="display:inline-block;background:${C.roseDk};color:#fff;text-decoration:none;padding:13px 28px;border-radius:999px;font-size:15px;font-weight:bold">Dejar mi opinión ⭐</a>
    </p>
    <p style="text-align:center;color:${C.muted};font-size:13px;margin:14px 0 0">
      O <a href="https://wa.me/${WPP}?text=${encodeURIComponent("Hola! Les comparto mi opinión sobre mi pedido " + pedidoNum(o.id) + ": ")}" style="color:${C.roseDk}">mándanosla por WhatsApp</a>. ${hayLote ? "" : "¿Ya se te acabó algo? "}
      <a href="${SITE_URL}${hayLote ? "/mayoreo" : "/amarea"}" style="color:${C.roseDk}">Volver a la tienda</a>
    </p>
    <p style="color:${C.muted};font-size:11.5px;margin-top:20px;text-align:center">
      Si nos autorizas, publicaríamos tu comentario con tu nombre de pila en nuestro sitio.
    </p>`;
  return envoltura(marca, "¿Cómo te fue con tu pedido?", `Pedido ${pedidoNum(o.id)}`, cuerpo);
}

export async function enviarCorreoResena(o: OrdenCorreo): Promise<boolean> {
  if (!emailConfigurado() || !o.email) return false;
  const resend = new Resend(process.env.RESEND_API_KEY);
  const marca = o.items.some((i) => i.tipo === "lote") ? "The Makeup Mayoreo" : "AMARÉA";
  try {
    await resend.emails.send({
      from: `${marca} <${EMAIL_NEGOCIO}>`,
      to: o.email,
      replyTo: EMAIL_AVISOS,
      subject: `¿Cómo te fue con tu pedido ${pedidoNum(o.id)}? 💬`,
      html: htmlResena(o),
    });
    return true;
  } catch (err) {
    console.error("[email] solicitud de opinión falló:", err);
    return false;
  }
}

// ---- Correo de CARRITO ABANDONADO (punto 4) ----
function htmlCarritoAbandonado(o: OrdenCorreo): string {
  const marca = o.items.some((i) => i.tipo === "lote") ? "The Makeup Mayoreo" : "AMARÉA";
  const nombre = o.cliente || o.envio?.nombre || "";
  const cuerpo = `
    <p style="color:${C.text};font-size:15px;margin:0 0 16px">¡Hola ${nombre}! Notamos que dejaste estos productos en tu carrito. Todavía te esperan 💄</p>
    ${tablaItems(o.items)}
    <table role="presentation" style="width:100%;border-collapse:collapse;margin-top:6px">
      ${totalRow("Subtotal", fmx(o.total), true)}
    </table>
    <p style="text-align:center;margin:22px 0 6px">
      <a href="${SITE_URL}/amarea" style="display:inline-block;background:${C.roseDk};color:#fff;text-decoration:none;padding:13px 30px;border-radius:999px;font-size:15px;font-weight:bold">Completar mi compra →</a>
    </p>
    <p style="color:${C.text};font-size:14px;margin:16px 0 0;background:${C.cream};padding:14px 16px;border-radius:10px;text-align:center">
      🎁 Usa el código <b style="color:${C.roseDk};letter-spacing:1px">BIENVENIDA10</b> y llévate <b>10% de descuento</b> en productos individuales.
    </p>
    <p style="text-align:center;margin:18px 0 0">
      <a href="https://wa.me/${WPP}" style="color:${C.roseDk};font-size:13px">¿Dudas? Escríbenos por WhatsApp</a>
    </p>`;
  return envoltura(marca, "¿Olvidaste algo? 💄", `Tu carrito en ${marca}`, cuerpo);
}

export async function enviarCorreoCarrito(o: OrdenCorreo): Promise<boolean> {
  if (!emailConfigurado() || !o.email) return false;
  const resend = new Resend(process.env.RESEND_API_KEY);
  const marca = o.items.some((i) => i.tipo === "lote") ? "The Makeup Mayoreo" : "AMARÉA";
  try {
    await resend.emails.send({
      from: `${marca} <${EMAIL_NEGOCIO}>`,
      to: o.email,
      subject: `¿Olvidaste algo? 💄 Tu carrito te espera · ${marca}`,
      html: htmlCarritoAbandonado(o),
    });
    return true;
  } catch (err) {
    console.error("[email] carrito abandonado falló:", err);
    return false;
  }
}

export async function enviarCorreoGuia(o: OrdenCorreo, g: DatosGuia): Promise<void> {
  if (!emailConfigurado() || !o.email) return;
  const resend = new Resend(process.env.RESEND_API_KEY);
  const marca = o.items.some((i) => i.tipo === "lote") ? "The Makeup Mayoreo" : "AMARÉA";
  try {
    await resend.emails.send({
      from: `${marca} <${EMAIL_NEGOCIO}>`,
      to: o.email,
      subject: `📦 La guía de tu pedido ${pedidoNum(o.id)} ya está lista · ${marca}`,
      html: htmlGuiaCliente(o, g),
    });
  } catch (err) {
    console.error("[email] guía cliente falló:", err);
  }
}
