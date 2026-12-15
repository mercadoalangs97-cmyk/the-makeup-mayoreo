import type { Metadata } from "next";
import Link from "next/link";
import { SITE_URL, NEGOCIO } from "../lib/site";
import WppLink from "../components/WppLink";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import s from "../components/marca.module.css";
import p from "../components/paginas.module.css";

export const metadata: Metadata = {
  title: "Cambios y devoluciones · The Makeup CDMX",
  description:
    "Política de cambios y devoluciones. Por higiene los cosméticos no admiten devolución, pero revisamos tu caso si llega un producto equivocado, con defecto de fábrica o falta una pieza.",
  alternates: { canonical: `${SITE_URL}/devoluciones` },
};

const CASOS = [
  { t: "Equivocado", d: "Distinto al que ordenaste." },
  { t: "Incompleto", d: "Falta una pieza de tu pedido." },
  { t: "Con defecto de fábrica", d: "El producto viene fallado de origen." },
];

export default function Devoluciones() {
  return (
    <div className={s.inicio}>
      <SiteHeader variant="landing" />
      <main className={p.pag}>
        <section className={p.portada}>
          <div className={p.ancho}>
            <span className={s.mano + " " + s.hola}>claro y sin letras chiquitas</span>
            <h1>Cambios y <em>devoluciones</em></h1>
            <p className={p.fecha}>Última actualización: diciembre 2026</p>
          </div>
        </section>

        <div className={p.estrecho + " " + p.hojas}>
          <section className={p.tarjeta}>
            <div>
              <h2>Por higiene, no hay cambios ni devoluciones</h2>
              <p>
                Por tratarse de productos de <strong>maquillaje y cosméticos</strong>, y por normas de{" "}
                <strong>higiene y seguridad</strong>, <strong>no aceptamos cambios ni devoluciones</strong>{" "}
                una vez que el producto fue entregado. Un cosmético que ya salió de nuestras manos no
                puede revenderse.
              </p>
              <p>
                Esto aplica a solicitudes por cambio de opinión, por el tono elegido, o por productos ya
                abiertos o usados.
              </p>
            </div>
          </section>
        </div>

        <section className={p.rosa}>
          <div className={p.estrecho + " " + p.franja}>
            <div className={s.titulo}>
              <span className={s.mano}>tu satisfacción nos importa</span>
              <h2>Escríbenos si <em>algo salió mal</em></h2>
              <p>Si tu pedido llega:</p>
            </div>
            <div className={p.casos}>
              {CASOS.map((c, i) => (
                <div key={c.t}><i>{i + 1}</i><h3>{c.t}</h3><p>{c.d}</p></div>
              ))}
            </div>
            <p>
              Escríbenos dentro de las <strong>72 horas</strong> siguientes a recibirlo, con{" "}
              <strong>fotos del producto y del empaque</strong> y tu <strong>número de pedido</strong>.
              Revisamos tu caso y te respondemos por el mismo medio.
            </p>
            <p>
              <strong>Daños en el envío:</strong> empacamos todo muy bien para que llegue en buen estado, pero no
              nos hacemos responsables por daños causados por la paquetería, y esas piezas no se reponen.
            </p>
          </div>
        </section>

        <section className={p.vino}>
          <div className={p.estrecho + " " + p.franja}>
            <div className={s.titulo}>
              <span className={s.mano} style={{ color: "#F7B9CA" }}>por WhatsApp o correo</span>
              <h2>Cómo <em>reportarlo</em></h2>
            </div>
            <div className={p.reportar}>
              <WppLink href={`https://wa.me/${NEGOCIO.whatsapp}`} fuente="whatsapp_devoluciones" className={s.btnClaro + " " + p.boton}>
                WhatsApp {NEGOCIO.telefono}
              </WppLink>
              <a href={`mailto:${NEGOCIO.email}`} className={p.subrayada}>{NEGOCIO.email}</a>
            </div>
            <p className={p.aviso}>
              Los reportes fuera del plazo de 72 horas, o de productos abiertos o usados por decisión de
              la clienta, no aplican para revisión.
            </p>
            <Link href="/terminos" className={p.subrayada}>Ver también nuestros Términos y condiciones →</Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
