import Link from "next/link";
import { Caveat } from "next/font/google";
import { ENVIO_AMAREA_GRATIS_DESDE, ENVIO_AMAREA_TARIFA, LOTES, WPP, fmx } from "../lib/lotes";
import { NEGOCIO, NEGOCIO_DIR } from "../lib/site";
import { imgOpt } from "../lib/img";
import { nombreDisplay, nombreCorto } from "../lib/productos";
import type { Favorito } from "../lib/favoritos";
import type { OpinionPublica } from "../lib/opiniones";
import WppLink from "../components/WppLink";
import EncabezadoInicio from "./EncabezadoInicio";
import BotonAgregar from "./BotonAgregar";
import s from "./inicio.module.css";

// Inicio de The Makeup + AMARÉA (rediseño de Alan, 14-dic-2026).
// Todo lo que se afirma aquí es real: precios de LOTES, reseñas publicadas desde
// el panel, fotos de lotes armados. Lo que no haya, no se pinta.
const caveat = Caveat({ subsets: ["latin"], weight: ["600"], display: "swap", variable: "--font-caveat" });

const wa = (msg: string) => `https://wa.me/${WPP}?text=${encodeURIComponent(msg)}`;

const BENEFICIOS = [
  "Paga por SPEI o depósito en OXXO",
  "Envíos a toda la República",
  "Marcas originales y selladas",
];
const LETRERO = ["Original", "Sellado", "Importado de EE. UU.", "Envíos a todo México", "Por pieza", "Al mayoreo"];

const PASOS = [
  { t: "Elige", d: "Escoge tus piezas o el tamaño de lote que más te convenga." },
  { t: "Paga", d: "Transferencia SPEI o depósito en OXXO. Si estás en CDMX o Estado de México, tu lote también puede ser contra entrega, con 10 % de anticipo." },
  { t: "Recibe", d: "Enviamos a toda la República con número de rastreo, o recoge tu lote en uno de nuestros 2 puntos de entrega." },
];

const FOTOS = [
  { src: "/inicio/lote-10-700.webp", alt: "Lote real de 10 piezas con e.l.f., Maybelline, L'Oréal y Pixi", t: "para empezar" },
  { src: "/inicio/lote-20-700.webp", alt: "Lote real de 20 piezas con productos de labios, ojos y rostro", t: "un poco de todo" },
  { src: "/inicio/lote-labiales-700.webp", alt: "Lote real de 20 labiales de NYX, L'Oréal, Maybelline y e.l.f.", t: "puros labiales" },
];

const PREGUNTAS = [
  {
    q: "¿Los productos son originales?",
    a: "Sí. Son productos originales y sellados de e.l.f., NYX, Maybelline, L'Oréal y Pixi, entre otras marcas. Son saldos importados de Estados Unidos, por eso el precio. Algún empaque puede traer un detalle por fuera, pero el producto va sellado.",
  },
  {
    q: "¿Tienen caducidad?",
    a: "Cada producto trae en su empaque su fecha o el símbolo del frasco abierto con un número, que indica cuántos meses dura una vez abierto.",
  },
  {
    q: "¿Puedo escoger las piezas de mi lote?",
    a: "Los lotes los armamos nosotras con variedad de marcas: eliges el tamaño, no pieza por pieza. Por WhatsApp también te mandamos fotos de los lotes que ya están armados, para que escojas el que más te guste.",
  },
  {
    q: "¿Cuánto cuesta el envío?",
    a: `En piezas sueltas (AMARÉA) es gratis desde ${fmx(ENVIO_AMAREA_GRATIS_DESDE)}; en compras menores cuesta ${fmx(ENVIO_AMAREA_TARIFA)}. En lotes se cotiza con tu código postal antes de pagar.`,
  },
  {
    q: "¿Cómo puedo pagar?",
    a: "Por transferencia SPEI o con depósito en efectivo en OXXO. Nos mandas tu comprobante por WhatsApp y te confirmamos. En CDMX y Estado de México, los lotes también se pueden pagar contra entrega en nuestros puntos, con 10 % de anticipo.",
  },
  {
    q: "¿Dan factura?",
    a: "No manejamos factura. Tu comprobante es la confirmación de tu pago y tu guía de envío.",
  },
];

const Onda = ({ de, a }: { de: string; a: string }) => (
  <div style={{ background: de, lineHeight: 0 }} aria-hidden="true">
    <svg viewBox="0 0 1440 48" preserveAspectRatio="none" className={s.onda}>
      <path d="M0 24 C 90 0 180 0 270 24 S 450 48 540 24 S 720 0 810 24 S 990 48 1080 24 S 1260 0 1350 24 S 1440 36 1440 24 V48 H0 Z" fill={a} />
    </svg>
  </div>
);

export default function Inicio({
  favoritos,
  opiniones,
  agotados,
}: {
  favoritos: Favorito[];
  opiniones: OpinionPublica[];
  agotados: string[];
}) {
  const lotes = LOTES.filter((l) => l.id.startsWith("mixto-")).sort((a, b) => a.piezas - b.piezas);
  const enLinea = lotes.filter((l) => !l.wppOnly);
  const primero = enLinea[0]?.id;
  const ultimo = enLinea[enLinea.length - 1]?.id;
  const etiqueta = (id: string, wppOnly: boolean) =>
    agotados.includes(id) ? "Agotado por ahora"
      : wppOnly ? "Por WhatsApp"
      : id === primero ? "Para empezar"
      : id === ultimo ? "Mejor precio"
      : "Al mayoreo";

  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: PREGUNTAS.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };

  return (
    <div className={`${s.inicio} ${caveat.variable}`}>
      <div className={s.beneficios}>
        {BENEFICIOS.map((b) => <span key={b}>{b}</span>)}
      </div>
      <EncabezadoInicio conResenas={opiniones.length > 0} />

      <main>
        <section className={s.hero}>
          <div className={s.heroInner}>
            <div className={s.heroTxt}>
              <span className={s.mano + " " + s.hola}>hola, bonita</span>
              <h1>Maquillaje <em>original,</em> a precio <em>justo.</em></h1>
              <p>
                e.l.f., NYX, Maybelline, L&apos;Oréal y más. Productos sellados, importados de
                Estados Unidos y enviados a toda la República.
              </p>
              <div className={s.botones}>
                <a href="#pieza" className={s.btnRojo}>Comprar por pieza</a>
                <a href="#mayoreo" className={s.btnAzul}>Ver lotes de mayoreo</a>
              </div>
            </div>
            <div className={s.heroFoto}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className={s.arco}
                src="/inicio/hero-lote-1024.webp"
                srcSet="/inicio/hero-lote-640.webp 640w, /inicio/hero-lote-1024.webp 1024w"
                sizes="(max-width: 860px) 86vw, 540px"
                alt="Lote real de maquillaje armado por The Makeup: e.l.f., NYX, Maybelline y L'Oréal"
                width={1024}
                height={1280}
                fetchPriority="high"
              />
              <div className={s.polaroidChica}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/inicio/hero-polaroid-420.webp" alt="Otro lote real de 15 piezas" width={420} height={420} />
                <span className={s.mano}>lotes reales</span>
              </div>
              <div className={s.sello}>100% original<br />y sellado</div>
            </div>
          </div>
        </section>

        <div className={s.letrero} aria-hidden="true">
          <div className={s.cinta}>
            {[...LETRERO, ...LETRERO, ...LETRERO, ...LETRERO].map((m, i) => (
              <span key={i}>
                {m}
                <svg width="16" height="16" viewBox="0 0 24 24"><path d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z" fill="#F7B9CA" /></svg>
              </span>
            ))}
          </div>
        </div>

        <section className={s.entradas}>
          <Link href="/amarea" className={s.entradaRoja}>
            <span className={s.mano}>para ti</span>
            <h2>AMARÉA, <em>belleza por pieza</em></h2>
            <p>Tus marcas favoritas pieza por pieza, con envío a todo México.</p>
            <b>Ver productos →</b>
          </Link>
          <Link href="/mayoreo" className={s.entradaAzul}>
            <span className={s.mano}>para tu negocio</span>
            <h2>The Makeup, <em>lotes para revender</em></h2>
            <p>Desde 10 piezas, a {fmx(Math.round(enLinea[0].precio / enLinea[0].piezas))} cada una. Entre más piezas, menor el precio.</p>
            <b>Ver lotes →</b>
          </Link>
        </section>

        <Onda de="#FFF8F1" a="#FCE6EA" />
        <section id="mayoreo" className={s.mayoreo}>
          <div className={s.ancho}>
            <div className={s.titulo}>
              <span className={s.mano} style={{ color: "var(--azul)" }}>The Makeup Mayoreo</span>
              <h2>Elige el tamaño de <em>tu lote</em></h2>
              <p>Armamos cada lote nosotras, con variedad de e.l.f., NYX, Maybelline y L&apos;Oréal. Tú escoges el tamaño.</p>
            </div>
            <div className={s.lotes}>
              {lotes.map((l) => {
                const agotado = agotados.includes(l.id);
                const clase = s.lote + (l.id === primero ? " " + s.loteAzul : "") + (agotado ? " " + s.loteAgotado : "");
                const cuerpo = (
                  <>
                    <span className={s.etiqueta}>{etiqueta(l.id, l.wppOnly)}</span>
                    <span className={s.piezas}><i>{l.piezas}</i> piezas</span>
                    <span className={s.precio}>{fmx(l.precio)}</span>
                    <span className={s.cadaUna}>{fmx(Math.round(l.precio / l.piezas))} por pieza</span>
                  </>
                );
                return agotado ? (
                  <div key={l.id} className={clase}>{cuerpo}</div>
                ) : (
                  <Link key={l.id} href={`/mayoreo?lote=${l.id}`} className={clase} prefetch={false}>
                    {cuerpo}
                    <span className={s.verLote}>Ver lote →</span>
                  </Link>
                );
              })}
            </div>
            <div className={s.pieLotes}>
              <p>
                El envío se cotiza según tu código postal. Paga por transferencia o depósito en OXXO;
                en CDMX y Estado de México también hay contra entrega.
              </p>
              <WppLink href={wa("¡Hola! Me interesa un lote de maquillaje")} fuente="whatsapp_inicio_lotes" className={s.btnAzul}>
                Pide tu lote por WhatsApp
              </WppLink>
            </div>
          </div>
        </section>

        <section id="pieza" className={s.bloque}>
          <div className={s.titulo}>
            <span className={s.mano}>AMARÉA · belleza por pieza</span>
            <h2>Favoritos de <em>la semana</em></h2>
            <p>
              Labiales, bases, correctores, rubores, sombras, máscaras y skincare de tus marcas.
              Envío gratis desde {fmx(ENVIO_AMAREA_GRATIS_DESDE)} en piezas sueltas.
            </p>
          </div>
          {favoritos.length > 0 && (
            <div className={s.productos}>
              {favoritos.map((p) => (
                <div key={p.sku} className={s.producto}>
                  <Link href={`/amarea/${p.sku}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={imgOpt(p.foto, 420)} alt={nombreDisplay(p)} width={420} height={420} loading="lazy" decoding="async" />
                    <span className={s.marca}>{p.marcaNorm}</span>
                    <span className={s.nombre}>{p.tonos > 1 ? `${p.nombre} · ${p.tonos} tonos` : nombreCorto(p)}</span>
                  </Link>
                  <span className={s.precioProd}>{fmx(p.precio_mxn ?? 0)}</span>
                  {p.tonos > 1
                    ? <Link href={`/amarea/${p.sku}`} className={s.btnProd}>Elegir tono</Link>
                    : <BotonAgregar p={p} className={s.btnProd} />}
                </div>
              ))}
            </div>
          )}
          <div><Link href="/amarea" className={s.btnRojo}>Ver todo el catálogo</Link></div>
        </section>

        <Onda de="#FFF8F1" a="#5E1329" />
        <section id="como" className={s.como}>
          <div className={s.ancho}>
            <div className={s.titulo}>
              <span className={s.mano} style={{ color: "#F7B9CA" }}>así de fácil</span>
              <h2>Comprar es <em>muy fácil</em></h2>
            </div>
            <div className={s.pasos}>
              {PASOS.map((p, i) => (
                <div key={p.t}><i>{i + 1}</i><h3>{p.t}</h3><p>{p.d}</p></div>
              ))}
            </div>
          </div>
        </section>

        <section className={s.bloque}>
          <div className={s.titulo}>
            <span className={s.mano}>sin filtros</span>
            <h2>Así se ven <em>nuestros lotes</em></h2>
            <p>Son fotos de lotes que armamos de verdad. Cada uno viaja protegido hasta ti, con número de rastreo.</p>
          </div>
          <div className={s.polaroids}>
            {FOTOS.map((f) => (
              <figure key={f.src}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.src} alt={f.alt} width={700} height={840} loading="lazy" decoding="async" />
                <figcaption className={s.mano}>{f.t}</figcaption>
              </figure>
            ))}
          </div>
        </section>

        {opiniones.length > 0 && (
          <section id="resenas" className={s.resenas}>
            <div className={s.ancho}>
              <div className={s.titulo}><h2>Lo que dicen <em>nuestras clientas</em></h2></div>
              <div className={s.resenasGrid}>
                {opiniones.map((o) => (
                  <figure key={o.id}>
                    <span className={s.estrellas} role="img" aria-label={`${o.calificacion} de 5 estrellas`}>
                      {"★".repeat(o.calificacion)}<i>{"★".repeat(5 - o.calificacion)}</i>
                    </span>
                    <blockquote>“{o.texto}”</blockquote>
                    <figcaption>{o.nombre}{o.ciudad ? ` · ${o.ciudad}` : ""}</figcaption>
                  </figure>
                ))}
              </div>
            </div>
          </section>
        )}

        <section id="faq" className={s.faq}>
          <div className={s.titulo}>
            <span className={s.mano}>¿dudas?</span>
            <h2>Preguntas <em>frecuentes</em></h2>
          </div>
          <div className={s.faqLista}>
            {PREGUNTAS.map((f, i) => (
              <details key={f.q} open={i === 0}><summary>{f.q}</summary><p>{f.a}</p></details>
            ))}
          </div>
        </section>

        <section className={s.cierre}>
          <span className={s.mano + " " + s.hola}>escríbenos</span>
          <h2>¿Lista para <em>tu lote?</em></h2>
          <WppLink href={wa("¡Hola! Quiero pedir un lote de maquillaje")} fuente="whatsapp_inicio_cierre" className={s.btnVino}>
            Pide el tuyo por WhatsApp
          </WppLink>
        </section>
      </main>

      <footer className={s.pie}>
        <div className={s.pieGrid}>
          <div>
            <span className={s.logo}>THE MAKEUP</span>
            <p>Maquillaje original, por pieza y al mayoreo.</p>
            <address>
              {NEGOCIO_DIR}<br />
              <a href={`mailto:${NEGOCIO.email}`}>{NEGOCIO.email}</a>
            </address>
          </div>
          <div>
            <b>Puntos de entrega</b>
            <span>Bosques de Aragón</span>
            <span>Colonia Sinatel</span>
            <small>Solo lotes, con cita. No tenemos tienda física.</small>
          </div>
          <div>
            <b>Tienda</b>
            <Link href="/amarea">Productos por pieza</Link>
            <Link href="/mayoreo">Lotes de mayoreo</Link>
            <Link href="/guias">Guías de maquillaje</Link>
            <Link href="/rastreo">Rastrea tu pedido</Link>
          </div>
          <div>
            <b>Ayuda</b>
            <Link href="/nosotros">Quiénes somos</Link>
            <Link href="/contacto">Contacto</Link>
            <Link href="/devoluciones">Cambios y devoluciones</Link>
            <Link href="/terminos">Términos y condiciones</Link>
            <Link href="/privacidad">Aviso de privacidad</Link>
          </div>
          <div>
            <b>¿Dudas? Escríbenos</b>
            <WppLink href={`https://wa.me/${WPP}`} fuente="whatsapp_footer" className={s.btnClaro}>WhatsApp</WppLink>
            <span>{NEGOCIO.telefono}</span>
          </div>
        </div>
        <div className={s.pagos}>
          <span>Formas de pago</span>
          <i>SPEI</i><i>Depósito en OXXO</i><i>Contra entrega (CDMX y Edomex, lotes)</i>
          <small>© 2026 The Makeup CDMX</small>
        </div>
      </footer>

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />
    </div>
  );
}
