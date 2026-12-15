import { FORMAS_PAGO } from "../lib/cobro";
import type { Metadata } from "next";
import Link from "next/link";
import { SITE_URL, NEGOCIO, NEGOCIO_DIR } from "../lib/site";
import WppLink from "../components/WppLink";
import { Cierre, Onda, wa } from "../components/Secciones";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import s from "../components/marca.module.css";
import p from "../components/paginas.module.css";

export const metadata: Metadata = {
  title: "Quiénes somos · The Makeup / AMARÉA",
  description:
    "Conoce a AMARÉA (The Makeup): tienda mexicana de maquillaje 100% original de marcas importadas, por pieza y al mayoreo, con envío a todo México.",
  alternates: { canonical: `${SITE_URL}/nosotros` },
};

const HISTORIA = [
  "The Makeup nació de un sueño: crear oportunidades para que más mujeres pudieran emprender, crecer y construir su propio camino.",
  "Comenzamos con una idea muy clara: demostrar que no se necesita una gran inversión para dar el primer paso. Queríamos brindarles a mujeres independientes la oportunidad de iniciar su propio negocio con pequeñas inversiones, ofreciendo productos accesibles y la posibilidad de generar ingresos propios.",
  "Lo que comenzó como un pequeño proyecto, poco a poco se convirtió en algo mucho más grande: una comunidad de mujeres con sueños, metas y ganas de salir adelante.",
  "Hoy, The Makeup sigue creciendo con la misma ilusión del primer día, manteniendo nuestro compromiso de impulsar a más mujeres a creer en ellas mismas y descubrir todo lo que son capaces de lograr.",
  "Porque creemos que detrás de cada pequeño emprendimiento puede existir un gran sueño.",
];

const COMPROMISOS = [
  { t: "Productos 100% originales", d: "Nunca vendemos imitaciones." },
  { t: "Pago seguro", d: `Pagas por ${FORMAS_PAGO}, directo al negocio, y te confirmamos por WhatsApp.` },
  { t: "Envíos con rastreo", d: "Empaque protegido y número de guía para que sigas tu pedido." },
  { t: "Atención cercana", d: "Te respondemos por WhatsApp y correo en horario de oficina." },
];

export default function Nosotros() {
  return (
    <div className={s.inicio}>
      <SiteHeader variant="landing" />
      <main className={p.pag}>
        <section className={s.hero}>
          <div className={s.heroInner}>
            <div className={s.heroTxt}>
              <span className={s.mano + " " + s.hola}>hola, soy Mar</span>
              <h1>Quiénes <em>somos</em></h1>
              <p>
                The Makeup y AMARÉA son un negocio mexicano que te acerca maquillaje 100% original de
                marcas importadas, a precios accesibles: e.l.f., NYX, Maybelline, L&apos;Oréal, Pixi,
                Starface y más.
              </p>
              <div className={s.botones}>
                <WppLink href={wa("¡Hola, Mar! Quiero más información")} fuente="whatsapp_nosotros" className={s.btnVino}>
                  Escríbeme por WhatsApp
                </WppLink>
              </div>
            </div>
            <div className={s.heroFoto}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className={s.arco}
                src="/nosotros/mar-800.webp"
                srcSet="/nosotros/mar-480.webp 480w, /nosotros/mar-800.webp 800w"
                sizes="(max-width: 860px) 86vw, 520px"
                alt="Mar, de The Makeup"
                width={800}
                height={1000}
                fetchPriority="high"
              />
              <div className={s.sello}>100% original<br />y sellado</div>
            </div>
          </div>
        </section>

        <section className={p.ancho + " " + p.historia}>
          <div className={s.titulo}>
            <span className={s.mano}>mi historia</span>
            <h2>Cómo empezó <em>The Makeup</em></h2>
          </div>
          <div className={p.hoja}>
            {HISTORIA.map((t) => <p key={t}>{t}</p>)}
            <span className={s.mano}>— Mar</span>
          </div>
        </section>

        <Onda de="#FFF8F1" a="#5E1329" />
        <section className={s.como}>
          <div className={s.ancho}>
            <div className={s.titulo}>
              <span className={s.mano} style={{ color: "#F7B9CA" }}>lo que prometo</span>
              <h2>Nuestro <em>compromiso</em></h2>
            </div>
            <div className={s.pasos + " " + p.cuatro}>
              {COMPROMISOS.map((c, i) => (
                <div key={c.t}><i>{i + 1}</i><h3>{c.t}</h3><p>{c.d}</p></div>
              ))}
            </div>
          </div>
        </section>

        <section className={s.bloque}>
          <div className={s.titulo}>
            <span className={s.mano} style={{ color: "var(--azul)" }}>qué hacemos</span>
            <h2>Dos formas de <em>comprar</em></h2>
          </div>
          <div className={s.entradas} style={{ padding: 0 }}>
            <Link href="/amarea" className={s.entradaRoja}>
              <span className={s.mano}>para ti</span>
              <h2>AMARÉA, <em>por pieza</em></h2>
              <p>Maquillaje para consumidoras, con envío a toda la República.</p>
              <b>Ver productos →</b>
            </Link>
            <Link href="/mayoreo" className={s.entradaAzul}>
              <span className={s.mano}>para tu negocio</span>
              <h2>The Makeup, <em>lotes de 10 a 500 piezas</em></h2>
              <p>Para revendedoras que quieren empezar o hacer crecer su negocio.</p>
              <b>Ver lotes →</b>
            </Link>
          </div>
        </section>

        <section className={p.rosa}>
          <div className={p.ancho + " " + p.donde} style={{ alignItems: "start" }}>
            <div>
              <span className={s.mano}>dónde estamos</span>
              <h2>{NEGOCIO.ciudad}, <em>{NEGOCIO.estado}</em></h2>
              <p>Operamos desde aquí y enviamos a todo México.<br />{NEGOCIO_DIR}</p>
            </div>
            <div>
              <span className={s.mano}>contáctame</span>
              <p>
                WhatsApp:{" "}
                <WppLink href={`https://wa.me/${NEGOCIO.whatsapp}`} fuente="whatsapp_nosotros" className={p.liga}>
                  {NEGOCIO.telefono}
                </WppLink>
              </p>
              <p>Correo: <a href={`mailto:${NEGOCIO.email}`} className={p.liga}>{NEGOCIO.email}</a></p>
              <p>Te respondo por WhatsApp y correo en horario de oficina.</p>
            </div>
          </div>
        </section>

        <Cierre mano="escríbeme" fuente="whatsapp_nosotros_cierre" />
      </main>
      <SiteFooter />
    </div>
  );
}
