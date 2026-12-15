import { ACEPTA_TARJETA } from "../lib/cobro";
import Encabezado, { type Seccion } from "./Encabezado";
import s from "./marca.module.css";

const BENEFICIOS = [
  ACEPTA_TARJETA ? "Paga con tarjeta, SPEI u OXXO" : "Paga por SPEI o depósito en OXXO",
  "Envíos a toda la República",
  "Marcas originales y selladas",
];

/** Barra de beneficios + menú. Igual en todo el sitio (rediseño 14-dic-2026). */
export default function SiteHeader({
  variant = "landing",
  conResenas = true,
}: {
  variant?: Seccion;
  conResenas?: boolean;
}) {
  return (
    <div className={`${s.inicio} ${s.marco}`}>
      <div className={s.beneficios}>
        {BENEFICIOS.map((b) => <span key={b}>{b}</span>)}
      </div>
      <Encabezado seccion={variant} conResenas={conResenas} />
    </div>
  );
}
