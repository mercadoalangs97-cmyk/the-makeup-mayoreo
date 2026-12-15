import { WPP } from "../lib/lotes";
import WppLink from "./WppLink";
import s from "./marca.module.css";

// Piezas que comparten el inicio y las páginas de ayuda.

export const wa = (msg: string) => `https://wa.me/${WPP}?text=${encodeURIComponent(msg)}`;

export const Onda = ({ de, a }: { de: string; a: string }) => (
  <div style={{ background: de, lineHeight: 0 }} aria-hidden="true">
    <svg viewBox="0 0 1440 48" preserveAspectRatio="none" className={s.onda}>
      <path d="M0 24 C 90 0 180 0 270 24 S 450 48 540 24 S 720 0 810 24 S 990 48 1080 24 S 1260 0 1350 24 S 1440 36 1440 24 V48 H0 Z" fill={a} />
    </svg>
  </div>
);

export const Cierre = ({ mano, fuente }: { mano: string; fuente: string }) => (
  <section className={s.cierre}>
    <span className={s.mano + " " + s.hola}>{mano}</span>
    <h2>¿Lista para <em>tu lote?</em></h2>
    <WppLink href={wa("¡Hola! Quiero pedir un lote de maquillaje")} fuente={fuente} className={s.btnVino}>
      Pide el tuyo por WhatsApp
    </WppLink>
  </section>
);
