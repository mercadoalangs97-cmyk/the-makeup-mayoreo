import { ACEPTA_TARJETA, FACTURA_RESPUESTA, FACTURA, FORMAS_PAGO } from "../lib/cobro";
import { ENVIO_AMAREA_GRATIS_DESDE, ENVIO_AMAREA_TARIFA, fmx } from "../lib/lotes";
import type { Metadata } from "next";
import Link from "next/link";
import { SITE_URL, NEGOCIO } from "../lib/site";
import WppLink from "../components/WppLink";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import s from "../components/marca.module.css";
import p from "../components/paginas.module.css";

export const metadata: Metadata = {
  title: "Términos y condiciones · The Makeup CDMX",
  description:
    "Términos y condiciones de compra en The Makeup / AMARÉA: productos originales, precios en MXN, pago por transferencia o depósito en OXXO, y envíos a todo México.",
  alternates: { canonical: `${SITE_URL}/terminos` },
};

export default function Terminos() {
  return (
    <div className={s.inicio}>
      <SiteHeader variant="landing" />
      <main className={p.pag}>
        <section className={p.portada}>
          <div className={p.ancho}>
            <span className={s.mano + " " + s.hola}>las reglas, en clarito</span>
            <h1>Términos y <em>condiciones</em></h1>
            <p className={p.fecha}>Última actualización: diciembre 2026</p>
          </div>
        </section>

        <div className={p.estrecho + " " + p.hojas}>
          <section className={p.tarjeta}>
            <i>1</i>
            <div>
              <h2>Sobre la tienda</h2>
              <p>
                The Makeup Mayoreo CDMX (AMARÉA) es una tienda en línea de maquillaje que vende por pieza
                a consumidoras y al mayoreo a revendedoras, con envíos a toda la República Mexicana. Al
                realizar una compra, aceptas estos términos.
              </p>
            </div>
          </section>
          <section className={p.tarjeta}>
            <i>2</i>
            <div>
              <h2>Productos</h2>
              <p>
                Todos nuestros productos son <strong>100% originales</strong> de marcas importadas
                (e.l.f., NYX, Maybelline, L&apos;Oréal, Pixi y más). Las imágenes son ilustrativas; los
                tonos pueden variar ligeramente según la pantalla. La disponibilidad está sujeta a
                existencias.
              </p>
            </div>
          </section>
          <section className={p.tarjeta}>
            <i>3</i>
            <div>
              <h2>Precios y pagos</h2>
              <p>
                Los precios están en <strong>pesos mexicanos (MXN)</strong>, con IVA incluido, y pueden
                cambiar sin previo aviso; el precio válido es el mostrado al momento de tu compra. El pago
                se hace por {FORMAS_PAGO} y otras tiendas, a la cuenta del negocio. El pedido se confirma al
                verificar el pago. {ACEPTA_TARJETA && "Los pagos con tarjeta los procesa nuestra pasarela de pago. "}
                No almacenamos datos de tarjetas. {FACTURA && FACTURA_RESPUESTA.replace("Sí. Mándanos", "Si necesitas factura, mándanos")}
              </p>
            </div>
          </section>
          <section className={p.tarjeta}>
            <i>4</i>
            <div>
              <h2>Envíos</h2>
              <p>
                Enviamos a todo México por paquetería con número de rastreo. En compras de{" "}
                <strong>piezas sueltas</strong> (AMARÉA), el envío es{" "}
                <strong>gratis desde {fmx(ENVIO_AMAREA_GRATIS_DESDE)} MXN</strong> y en compras menores tiene un
                costo fijo de <strong>{fmx(ENVIO_AMAREA_TARIFA)} MXN</strong>. El envío de los{" "}
                <strong>lotes de mayoreo</strong> se cotiza por código postal antes de pagar. Hacemos envíos de <strong>martes a viernes</strong>,
                excepto días festivos: los pedidos con pago acreditado antes de las 12:00 h de esos días
                salen el mismo día, y los demás salen el siguiente día de envío. Una vez que sale tu
                pedido, los tiempos de entrega son estimados (aprox. 2 a 5 días hábiles según el destino) y
                dependen de la paquetería.
              </p>
            </div>
          </section>
          <section className={p.tarjeta}>
            <i>5</i>
            <div>
              <h2>Cambios y devoluciones</h2>
              <p>
                Por higiene, los productos de maquillaje no admiten cambios ni devoluciones una vez
                entregados. Si recibes un producto equivocado, con defecto de fábrica o te falta una pieza, repórtalo
                dentro de las 72 horas y revisamos tu caso. Empacamos todo muy bien para que llegue en buen estado,
                pero no nos hacemos responsables por daños causados por la paquetería. Consulta el detalle
                en nuestra <Link href="/devoluciones" className={p.liga}>Política de cambios y devoluciones</Link>.
              </p>
            </div>
          </section>
          <section className={p.tarjeta}>
            <i>6</i>
            <div>
              <h2>Contacto</h2>
              <p>
                Para cualquier duda: WhatsApp{" "}
                <WppLink href={`https://wa.me/${NEGOCIO.whatsapp}`} fuente="whatsapp_terminos" className={p.liga}>
                  {NEGOCIO.telefono}
                </WppLink>{" "}
                o correo <a href={`mailto:${NEGOCIO.email}`} className={p.liga}>{NEGOCIO.email}</a>.
              </p>
            </div>
          </section>
          <section className={p.tarjeta}>
            <i>7</i>
            <div>
              <h2>Legislación aplicable</h2>
              <p>
                Estos términos se rigen por las leyes de los Estados Unidos Mexicanos. Cualquier
                controversia se atenderá conforme a la Ley Federal de Protección al Consumidor (PROFECO) y
                ante los tribunales de la Ciudad de México.
              </p>
            </div>
          </section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
