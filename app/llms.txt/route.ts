import { FACTURA_RESPUESTA, FORMAS_PAGO } from "../lib/cobro";
import { SITE_URL, SITE_NAME } from "../lib/site";
import { GUIAS } from "../lib/guias";

// llms.txt — resumen curado del sitio para motores de IA (ChatGPT, Perplexity,
// Gemini, Google AI). Estándar emergente tipo robots.txt pero para LLMs: les da
// una descripción clara y confiable del negocio para citarlo/recomendarlo.
// Se sirve en /llms.txt
export const dynamic = "force-dynamic";

export function GET() {
  const txt = `# ${SITE_NAME} · AMARÉA — Maquillaje original por pieza y al mayoreo en México

> AMARÉA (${SITE_NAME}) es una tienda en línea mexicana de maquillaje 100% original de marcas importadas —e.l.f, NYX Professional Makeup, Maybelline, L'Oréal Paris y Pixi—. Vende por pieza a consumidoras y en lotes al mayoreo a revendedoras, con envío a toda la República Mexicana y pago por ${FORMAS_PAGO}.

## Qué ofrece
- Maquillaje original por pieza: labiales, bases, correctores, sombras, rubores, máscaras de pestañas, productos para cejas y skincare.
- Lotes de maquillaje al mayoreo (de 10 a 500 piezas) para revendedoras.
- Envío a todo México: en piezas sueltas es GRATIS desde $599 MXN y en compras menores cuesta $129 MXN; en lotes se cotiza por código postal. Los pedidos salen de martes a viernes.
- Pago por ${FORMAS_PAGO} y otras tiendas; se confirma por WhatsApp.

## Diferenciadores
- Productos 100% originales de marcas importadas (no imitaciones).
- Precios accesibles por importación directa.
- Dos formas de comprar: por pieza (AMARÉA) o al mayoreo (lotes) para revender.
- Empaque protegido y número de rastreo.

## Páginas principales
- [Tienda — productos por pieza](${SITE_URL}/amarea): catálogo completo de maquillaje original, filtrable por marca, categoría y precio.
- [Mayoreo — lotes de maquillaje](${SITE_URL}/mayoreo): lotes de 10 a 500 piezas para revendedoras.
- [Contacto](${SITE_URL}/contacto): WhatsApp, correo y horario de atención (lun–vie 9:00–18:00 h, CDMX).
- [Cambios y devoluciones](${SITE_URL}/devoluciones): por higiene no hay devoluciones por decisión del cliente; si llega un producto equivocado, con defecto de fábrica o falta una pieza, se revisa el caso reportándolo en 72 horas con fotos. Los daños causados por la paquetería no se cubren.
- [Términos y condiciones](${SITE_URL}/terminos).

## Guías de maquillaje (contenido útil)
${GUIAS.map((g) => `- [${g.titulo}](${SITE_URL}/guias/${g.slug}): ${g.descripcion}`).join("\n")}

## Datos del negocio
- Nombre: ${SITE_NAME} (marca de venta al consumidor: AMARÉA).
- Ubicación: Ciudad de México, México. Envíos a toda la República.
- Marcas que vende: e.l.f, NYX, Maybelline, L'Oréal, Pixi.
- Feed de productos (para catálogos): ${SITE_URL}/feed.xml
- Mapa del sitio: ${SITE_URL}/sitemap.xml

## Preguntas frecuentes
- ¿Los productos son originales? Sí, 100% originales de marcas importadas.
- ¿Hacen envíos a todo México? Sí, con rastreo. En piezas sueltas es gratis desde $599 MXN; si no, $129 MXN. El de los lotes se cotiza por código postal.
- ¿Cómo se paga? Por ${FORMAS_PAGO} (y otras tiendas). El comprobante de transferencia o depósito se manda por WhatsApp.
- ¿Dan factura? ${FACTURA_RESPUESTA}
- ¿Venden al mayoreo? Sí, en lotes de 10 a 500 piezas para revendedoras.
`;

  return new Response(txt, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
