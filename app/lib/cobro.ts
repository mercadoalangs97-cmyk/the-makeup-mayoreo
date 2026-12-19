// Lo que el sitio DICE sobre tarjeta y factura, en un solo lugar (14-dic-2026).
// Prender cada uno solo cuando ya funcione de verdad:
//  - ACEPTA_TARJETA: cuando la pasarela ya cobre en el carrito y en la cotización.
//    Esto cambia textos, NO conecta el cobro (ver lib/stripe.ts, api/checkout y
//    api/cotizacion/pagar, y los avisos "Estamos activando nuestra nueva pasarela").
//  - FACTURA: cuando Mar ya tenga su RFC y pueda timbrar. Confirmar antes el plazo.
// El bot lleva su propia copia de estas reglas en makeup-bot/src/conocimiento.ts y agente.ts.
export const ACEPTA_TARJETA: boolean = true; // 17-dic-2026: Stripe en modo activo
export const FACTURA: boolean = true; // 18-dic-2026: autofactura con Facturama (RFC de María), compras pagadas desde el 1-ene-2027; ver lib/factura.ts

/** "Tarjeta, transferencia SPEI o depósito en efectivo en OXXO" */
export const FORMAS_PAGO = ACEPTA_TARJETA
  ? "tarjeta, transferencia SPEI o depósito en efectivo en OXXO"
  : "transferencia SPEI o depósito en efectivo en OXXO";
export const FORMAS_PAGO_CORTO = ACEPTA_TARJETA ? "tarjeta, SPEI u OXXO" : "SPEI o depósito en OXXO";

export const FACTURA_CORTO = FACTURA ? "Facturamos si lo pides (más IVA, desde enero 2027)." : "No emitimos factura.";
export const FACTURA_RESPUESTA = FACTURA
  ? "Sí, en compras pagadas desde el 1 de enero de 2027. La factura es más IVA: marca «Quiero factura» en tu cotización antes de pagar y, al confirmarse tu pago, te llega una liga para generarla tú misma con los datos de tu constancia, dentro del mismo mes de tu compra."
  : "No manejamos factura. Tu comprobante es la confirmación de tu pago y tu guía de envío.";

export const mayus = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
