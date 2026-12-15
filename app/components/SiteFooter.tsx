import { ACEPTA_TARJETA } from "../lib/cobro";
import Link from "next/link";
import { WPP } from "../lib/lotes";
import { NEGOCIO, NEGOCIO_DIR } from "../lib/site";
import WppLink from "./WppLink";
import s from "./marca.module.css";

/** Pie único del sitio. Las formas de pago son las que de verdad se aceptan hoy. */
export default function SiteFooter() {
  return (
    <div className={`${s.inicio} ${s.marco}`}>
      <footer className={s.pie}>
        <div className={s.pieGrid}>
          <div>
            <span className={s.logo}>THE MAKEUP</span>
            <p>
              The Makeup Mayoreo CDMX. Maquillaje original por pieza y al mayoreo: e.l.f., NYX,
              Maybelline, L&apos;Oréal, Pixi y más.
            </p>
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
            <Link href="/proveedor-maquillaje">Proveedor de maquillaje</Link>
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
          {ACEPTA_TARJETA && <i>Tarjeta</i>}<i>SPEI</i><i>Depósito en OXXO</i><i>Contra entrega (CDMX y Edomex, lotes)</i>
          <small>© 2026 The Makeup CDMX</small>
        </div>
      </footer>
    </div>
  );
}
