import { ACEPTA_TARJETA, FACTURA } from "../lib/cobro";
import type { Metadata } from "next";
import { SITE_URL, NEGOCIO, NEGOCIO_DIR } from "../lib/site";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import s from "../components/marca.module.css";
import p from "../components/paginas.module.css";

export const metadata: Metadata = {
  title: "Aviso de Privacidad · The Makeup / AMARÉA",
  description:
    "Aviso de Privacidad de The Makeup / AMARÉA: qué datos recabamos, para qué los usamos, con quién los compartimos y cómo ejercer tus derechos ARCO.",
  alternates: { canonical: `${SITE_URL}/privacidad` },
};

export default function Privacidad() {
  return (
    <div className={s.inicio}>
      <SiteHeader variant="landing" />
      <main className={p.pag}>
        <section className={p.portada}>
          <div className={p.ancho}>
            <span className={s.mano + " " + s.hola}>tus datos, en buenas manos</span>
            <h1>Aviso de <em>privacidad</em></h1>
            <p className={p.fecha}>Última actualización: diciembre 2026</p>
            <p className={p.intro}>
              En <strong>{NEGOCIO.nombre}</strong> respetamos y protegemos tus datos personales. Este Aviso
              de Privacidad describe qué información recabamos, con qué fines la usamos y cómo puedes ejercer
              tus derechos.
            </p>
          </div>
        </section>

        <div className={p.estrecho + " " + p.hojas}>
          <section className={p.tarjeta}>
            <div>
              <h2>Responsable de tus datos</h2>
              <p>
                {NEGOCIO.nombre}, con domicilio en {NEGOCIO_DIR}, es responsable del tratamiento de tus
                datos personales. Puedes contactarnos en <a href={`mailto:${NEGOCIO.email}`} className={p.liga}>{NEGOCIO.email}</a>{" "}
                o por WhatsApp al {NEGOCIO.telefono}.
              </p>
            </div>
          </section>
          <section className={p.tarjeta}>
            <div>
              <h2>Datos que recabamos</h2>
              <ul>
                <li><strong>Identificación y contacto:</strong> nombre, correo electrónico y teléfono/WhatsApp.</li>
                <li><strong>Datos de envío:</strong> domicilio, colonia, código postal, ciudad y estado, y referencias de entrega.</li>
                <li>
                  <strong>Datos de pago:</strong> los procesa directamente el banco que recibe tu transferencia
                  o depósito{ACEPTA_TARJETA && ", o la pasarela de pago si usas tarjeta"}. <strong>No almacenamos</strong> datos de tarjetas.
                </li>
                {FACTURA && <li><strong>Datos fiscales,</strong> solo si pides factura: RFC, nombre o razón social, régimen, código postal y uso del CFDI.</li>}
                <li>
                  <strong>Datos de navegación:</strong> información anónima de uso del sitio (por ejemplo, con
                  Google Analytics) para mejorar tu experiencia.
                </li>
              </ul>
            </div>
          </section>
          <section className={p.tarjeta}>
            <div>
              <h2>Para qué usamos tus datos</h2>
              <ul>
                <li>Procesar, preparar y enviar tus pedidos.</li>
                <li>Darte atención y responder tus dudas o aclaraciones.</li>
                <li>Con tu consentimiento, enviarte novedades y promociones (puedes darte de baja cuando quieras).</li>
              </ul>
            </div>
          </section>
          <section className={p.tarjeta}>
            <div>
              <h2>Con quién compartimos datos</h2>
              <p>
                Solo compartimos lo necesario para operar tu compra, con proveedores que nos ayudan a
                brindarte el servicio:
              </p>
              <ul>
                <li><strong>Paqueterías</strong> (por ejemplo Estafeta, vía Skydropx) — para entregarte tu pedido.</li>
                <li><strong>Proveedores de correo y alojamiento</strong> — para enviarte confirmaciones y operar el sitio.</li>
              </ul>
              <p>No vendemos ni rentamos tus datos personales a terceros con fines comerciales.</p>
            </div>
          </section>
          <section className={p.tarjeta}>
            <div>
              <h2>Tus derechos (ARCO)</h2>
              <p>
                Tienes derecho a <strong>Acceder</strong>, <strong>Rectificar</strong>,{" "}
                <strong>Cancelar</strong> u <strong>Oponerte</strong> al uso de tus datos, así como a revocar
                tu consentimiento. Para ejercerlos, escríbenos a <a href={`mailto:${NEGOCIO.email}`} className={p.liga}>{NEGOCIO.email}</a>{" "}
                indicando tu solicitud; te responderemos en un plazo razonable.
              </p>
            </div>
          </section>
          <section className={p.tarjeta}>
            <div>
              <h2>Datos sensibles</h2>
              <p>No recabamos datos personales sensibles (como origen étnico, estado de salud, creencias, etc.).</p>
            </div>
          </section>
          <section className={p.tarjeta}>
            <div>
              <h2>Cambios a este aviso</h2>
              <p>
                Podemos actualizar este Aviso de Privacidad. Cualquier cambio se publicará en esta misma
                página con su fecha de actualización.
              </p>
            </div>
          </section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
