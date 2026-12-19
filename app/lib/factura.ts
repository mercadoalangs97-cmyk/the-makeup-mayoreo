// Factura en The Makeup (Alan, 18-dic-2026). Todo lo que se cobra y se timbra sale de AQUÍ:
// la página de la cotización, el cobro con tarjeta, la transferencia, la autofactura y el bot.
//
//  - Emite María de los Ángeles Sánchez González (RESICO, 626), con su cuenta de Facturama.
//  - Solo ventas pagadas desde el 1 de enero de 2027.
//  - La factura es MÁS IVA: la clienta marca «Quiero factura» ANTES de pagar y el total sube 16 %.
//  - Si paga con tarjeta, además se le cobra la comisión del banco sobre ese IVA (el resto del
//    precio ya la absorbe el negocio, como siempre).
//  - No hay factura global: lo que no pide factura no se factura (decisión de Alan).
import { createHmac, timingSafeEqual } from "node:crypto";

export const IVA = 0.16;

/** Primer momento facturable: 1-ene-2027 00:00 en la Ciudad de México. */
export const FACTURA_DESDE = Number(process.env.FACTURA_DESDE_MS) || Date.parse("2027-01-01T00:00:00-06:00"); // la variable solo para pruebas locales
export const FACTURA_DESDE_TEXTO = "1 de enero de 2027";

/**
 * Comisión de Stripe con tarjeta mexicana: 3.6 % + IVA de la comisión = 4.176 % de lo cobrado.
 * Se cobra "hacia arriba" para que al negocio le quede el IVA completo después de la comisión.
 * (La cuota fija de $3 ya la paga la compra; no se repite.)
 */
export const COMISION_TARJETA = 0.036 * 1.16;

const r2 = (n: number) => Math.round(n * 100) / 100;

export function facturaDisponible(ahora = Date.now()): boolean {
  return ahora >= FACTURA_DESDE;
}

/** ¿La clienta pidió factura en esta cotización? (se guarda en cotizaciones.envio.factura) */
export function facturaPedida(cot: { envio?: unknown } | null | undefined): boolean {
  const e = (cot?.envio || {}) as { factura?: unknown };
  return e.factura === true;
}

export type CargosFactura = { iva: number; recargoTarjeta: number };

/**
 * IVA y comisión sobre lo que se cobra (productos con descuento + envío).
 * `base` va SIN IVA: los precios del sitio no lo incluyen.
 */
export function cargosFactura(base: number): CargosFactura {
  const iva = r2(Math.max(0, base) * IVA);
  // Se redondea a un monto que en el CFDI cuadre al centavo (base + su IVA, cada uno a centavos).
  const baseRecargo = r2((iva * COMISION_TARJETA) / (1 - COMISION_TARJETA) / 1.16);
  const recargoTarjeta = r2(baseRecargo + r2(baseRecargo * IVA));
  return { iva, recargoTarjeta };
}

/** Liga firmada de autofactura por cotización: con el puro folio cualquiera timbraría la compra de otra. */
export function tokenFactura(cotizacionId: string): string | null {
  const s = process.env.BOT_SECRET || "";
  return s ? createHmac("sha256", s).update(`factura:${cotizacionId.toUpperCase()}`).digest("base64url").slice(0, 16) : null;
}
export function tokenFacturaValido(cotizacionId: string, t: string | null | undefined): boolean {
  const esperado = tokenFactura(cotizacionId);
  if (!esperado || !t) return false;
  const a = Buffer.from(esperado), b = Buffer.from(String(t));
  return a.length === b.length && timingSafeEqual(a, b);
}
export function ligaFactura(sitio: string, cotizacionId: string): string | null {
  const t = tokenFactura(cotizacionId);
  return t ? `${sitio.replace(/\/$/, "")}/factura/${encodeURIComponent(cotizacionId)}?t=${t}` : null;
}
