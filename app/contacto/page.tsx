import type { Metadata } from "next";
import Link from "next/link";
import { SITE_URL, NEGOCIO, NEGOCIO_DIR } from "../lib/site";
import WppLink from "../components/WppLink";
import { Cierre } from "../components/Secciones";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import s from "../components/marca.module.css";
import p from "../components/paginas.module.css";

export const metadata: Metadata = {
  title: "Contacto · The Makeup CDMX",
  description:
    "Contáctanos por WhatsApp o correo. Atendemos a consumidoras y a revendedoras en todo México: dudas de productos, lotes al mayoreo y pedidos.",
  alternates: { canonical: `${SITE_URL}/contacto` },
};

const WA = `https://wa.me/${NEGOCIO.whatsapp}`;

export default function Contacto() {
  return (
    <div className={s.inicio}>
      <SiteHeader variant="landing" />
      <main className={p.pag}>
        <section className={s.hero}>
          <div className={s.heroInner}>
            <div className={s.heroTxt}>
              <span className={s.mano + " " + s.hola}>estamos para ayudarte</span>
              <h1>Con<em>tacto</em></h1>
              <p>
                ¿Tienes dudas sobre un producto, tu pedido o el mayoreo? Escríbenos y con gusto te
                atendemos.
              </p>
              <div className={s.botones}>
                <WppLink href={WA} fuente="whatsapp_contacto" className={s.btnVino}>Escríbenos por WhatsApp</WppLink>
              </div>
            </div>
            <div className={p.chat} aria-hidden="true">
              <p>Hola, ¿tienen lotes de 10 piezas?</p>
              <p>¡Claro! Cuéntame tu código postal y te cotizo el envío.</p>
              <span className={s.mano}>así de fácil</span>
            </div>
          </div>
        </section>

        <section className={p.ancho + " " + p.vias}>
          <div className={p.via + " " + p.viaVino}>
            <span className={s.mano} style={{ color: "#F7B9CA" }}>la forma más rápida</span>
            <h2>WhatsApp</h2>
            <WppLink href={WA} fuente="whatsapp_contacto" className={p.dato}>{NEGOCIO.telefono}</WppLink>
            <WppLink href={WA} fuente="whatsapp_contacto" className={s.btnClaro}>Escribir ahora</WppLink>
          </div>
          <div className={p.via + " " + p.viaBlanca}>
            <span className={s.mano}>por escrito</span>
            <h2>Correo</h2>
            <a href={`mailto:${NEGOCIO.email}`} className={p.dato}>{NEGOCIO.email}</a>
            <p>Te respondemos en horario de atención.</p>
          </div>
          <div className={p.via + " " + p.viaAzul}>
            <span className={s.mano} style={{ color: "#D5E1F7" }}>cuándo respondemos</span>
            <h2>Horario de atención</h2>
            <p className={p.fuerte}>Lunes a viernes, de <strong>9:00 a 18:00 h</strong> (hora de la Ciudad de México).</p>
            <p>Los mensajes recibidos fuera de este horario los respondemos el siguiente día hábil.</p>
          </div>
        </section>

        <section className={p.rosa}>
          <div className={p.ancho + " " + p.donde}>
            <div>
              <span className={s.mano}>dónde estamos</span>
              <h2>{NEGOCIO.ciudad}, <em>{NEGOCIO.estado}</em></h2>
            </div>
            <div>
              <p>
                {NEGOCIO.nombre}. Maquillaje original por pieza y al mayoreo. Envíos a todo México.
                <br />{NEGOCIO_DIR}
              </p>
              <p>Consulta cómo cuidamos tus datos en nuestro <Link href="/privacidad" className={p.liga}>Aviso de privacidad</Link>.</p>
            </div>
          </div>
        </section>

        <Cierre mano="escríbenos" fuente="whatsapp_contacto_cierre" />
      </main>
      <SiteFooter />
    </div>
  );
}
