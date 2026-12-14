"use client";

import { useCart } from "../lib/cart";
import { imgOpt } from "../lib/img";
import { mayoreoDeFila } from "../lib/mayoreo";
import { nombreCorto, type Producto } from "../lib/productos";

export default function BotonAgregar({ p, className }: { p: Producto; className: string }) {
  const { add } = useCart();
  return (
    <button
      className={className}
      aria-label={"Agregar " + p.nombre}
      onClick={() =>
        add(
          {
            id: "prod:" + p.sku,
            tipo: "producto",
            nombre: nombreCorto(p),
            precio: p.precio_mxn ?? 0,
            foto: imgOpt(p.foto, 200) ?? p.foto,
            max: p.stock,
            sub: p.marcaNorm,
            mayoreo: mayoreoDeFila(p),
          },
          1
        )
      }
    >
      Agregar
    </button>
  );
}
