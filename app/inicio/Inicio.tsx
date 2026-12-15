import { FACTURA_RESPUESTA, FORMAS_PAGO, mayus } from "../lib/cobro";
import Link from "next/link";
import { ENVIO_AMAREA_GRATIS_DESDE, ENVIO_AMAREA_TARIFA, LOTES, fmx } from "../lib/lotes";
import { imgOpt } from "../lib/img";
import { nombreDisplay, nombreCorto } from "../lib/productos";
import type { Favorito } from "../lib/favoritos";
import type { OpinionPublica } from "../lib/opiniones";
import WppLink from "../components/WppLink";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import { Cierre, Onda, wa } from "../components/Secciones";
import BotonAgregar from "./BotonAgregar";
import s from "../components/marca.module.css";

// Inicio de The Makeup + AMARÉA (rediseño de Alan, 14-dic-2026).
// Todo lo que se afirma aquí es real: precios de LOTES, reseñas publicadas desde
// el panel, fotos de lotes armados. Lo que no haya, no se pinta.

const LETRERO = ["Original", "Sellado", "Importado de EE. UU.", "Envíos a todo México", "Por pieza", "Al mayoreo"];

const PASOS = [
  { t: "Elige", d: "Escoge tus piezas o el tamaño de lote que más te convenga." },
  { t: "Paga", d: `${mayus(FORMAS_PAGO)}. Si estás en CDMX o Estado de México, tu lote también puede ser contra entrega, con 10 % de anticipo.` },
  { t: "Recibe", d: "Enviamos a toda la República con número de rastreo, o recoge tu lote en uno de nuestros 2 puntos de entrega." },
];

const FOTO_LABIOS =
  "https://yekvehkmgunoafccwmyp.supabase.co/storage/v1/object/public/product-photos/sitio/elf-glow-reviver.jpg";

const FOTOS = [
  { src: "/inicio/lote-10-700.webp", alt: "Lote real de 10 piezas con e.l.f., Maybelline, L'Oréal y Pixi", t: "para empezar" },
  { src: "/inicio/lote-20-700.webp", alt: "Lote real de 20 piezas con productos de labios, ojos y rostro", t: "un poco de todo" },
  { src: "/inicio/lote-labiales-700.webp", alt: "Lote real de 20 labiales de NYX, L'Oréal, Maybelline y e.l.f.", t: "puros labiales" },
];

const LOTES_MIXTOS = LOTES.filter((l) => l.id.startsWith("mixto-")).sort((a, b) => a.piezas - b.piezas);

const PREGUNTAS: { q: string; a: string; link?: { href: string; t: string } }[] = [
  {
    q: "¿Los productos de maquillaje son originales?",
    a: "Sí. Todo nuestro catálogo es 100% original y sellado, de marcas importadas como e.l.f., NYX Professional Makeup, Maybelline New York, L'Oréal Paris y Pixi. No vendemos imitaciones. Son saldos importados de Estados Unidos, por eso el precio. Algún empaque puede traer un detalle por fuera, pero el producto va sellado.",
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
    q: "¿Hacen envíos a todo México y cuánto cuestan?",
    a: `Sí, enviamos a toda la República Mexicana por paquetería con número de rastreo. En piezas sueltas (AMARÉA) es gratis desde ${fmx(ENVIO_AMAREA_GRATIS_DESDE)}; en compras menores cuesta ${fmx(ENVIO_AMAREA_TARIFA)}. En lotes se cotiza con tu código postal antes de pagar.`,
  },
  {
    q: "¿Cómo puedo pagar mi maquillaje?",
    a: `Por ${FORMAS_PAGO}. Si transfieres o depositas, nos mandas tu comprobante por WhatsApp y te confirmamos. En CDMX y Estado de México, los lotes también se pueden pagar contra entrega en nuestros puntos, con 10 % de anticipo.`,
  },
  {
    q: "¿Venden maquillaje al mayoreo para revender?",
    a: `Sí. Además de la venta por pieza, tenemos lotes de maquillaje al mayoreo para revendedoras, desde ${LOTES_MIXTOS[0].piezas} hasta ${LOTES_MIXTOS[LOTES_MIXTOS.length - 1].piezas} piezas.`,
    link: { href: "/mayoreo", t: "Conoce los lotes de mayoreo →" },
  },
  {
    q: "¿Dan factura?",
    a: FACTURA_RESPUESTA,
  },
];

export default function Inicio({
  favoritos,
  opiniones,
  agotados,
}: {
  favoritos: Favorito[];
  opiniones: OpinionPublica[];
  agotados: string[];
}) {
  const lotes = LOTES_MIXTOS;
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
    <div className={s.inicio}>
      <SiteHeader variant="inicio" conResenas={opiniones.length > 0} />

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
                El envío se cotiza según tu código postal. Paga por {FORMAS_PAGO};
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

        {/* Texto que Google ya tenía leído del inicio anterior (marcas, categorías y
            envíos). Sostiene las búsquedas de "maquillaje cdmx" y por marca: no quitar. */}
        <section className={s.sobre}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imgOpt(FOTO_LABIOS, 700) ?? FOTO_LABIOS}
            alt="Lip oils e.l.f Glow Reviver en tonos Wild Cherry, Pink Quartz, Cherry Cola y Cinnamon Dreamz — labiales e.l.f originales en México"
            width={1254}
            height={1254}
            loading="lazy"
            decoding="async"
          />
          <div>
            <span className={s.mano}>por pieza y al mayoreo</span>
            <h2>Maquillaje original, <em>sin pagar de más</em></h2>
            <p>
              En <b>AMARÉA</b> encuentras <b>maquillaje 100% original</b> de las marcas que amas:{" "}
              <b>e.l.f. Cosmetics, NYX Professional Makeup, Maybelline New York, L&apos;Oréal Paris y Pixi</b>,
              pieza por pieza y con envío a CDMX, Estado de México y toda la República. Importamos
              directamente para ofrecerte precios más accesibles que en tienda departamental.
            </p>
            <p>
              Explora <b>labiales</b> mate y glossy, <b>bases y correctores</b> para todo tipo de
              piel, <b>sombras de ojos</b>, <b>rubores</b>, <b>máscaras de pestañas</b>, productos
              para <b>cejas</b> y <b>skincare</b>. Y si vendes maquillaje, en <b>The Makeup Mayoreo
              CDMX</b> armamos lotes surtidos para revendedoras.
            </p>
            <ul>
              <li><Link href="/guias/maquillaje-original-como-saber-si-es-autentico">Cómo saber si un maquillaje es original</Link></li>
              <li><Link href="/guias/como-elegir-base-de-maquillaje">Cómo elegir tu base</Link></li>
              <li><Link href="/proveedor-maquillaje">Proveedor de maquillaje original en México</Link></li>
              <li><Link href="/guias/como-vender-maquillaje-al-mayoreo">Cómo vender maquillaje al mayoreo</Link></li>
            </ul>
          </div>
        </section>

        <section id="faq" className={s.faq}>
          <div className={s.titulo}>
            <span className={s.mano}>¿dudas?</span>
            <h2>Preguntas <em>frecuentes</em></h2>
          </div>
          <div className={s.faqLista}>
            {PREGUNTAS.map((f, i) => (
              <details key={f.q} open={i === 0}><summary>{f.q}</summary><p>{f.a}{f.link && <> <Link href={f.link.href}>{f.link.t}</Link></>}</p></details>
            ))}
          </div>
        </section>

        <Cierre mano="escríbenos" fuente="whatsapp_inicio_cierre" />
      </main>

      <SiteFooter />

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />
    </div>
  );
}
