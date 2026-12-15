import { claveVariante, type Producto } from "./productos";

export type Favorito = Producto & { tonos: number };

// Los 8 de "Favoritos de la semana" (inicio). Se escogen a mano: para cambiarlos
// basta editar esta lista. Si alguno se agota, su lugar lo toma otro producto
// disponible, de una marca que aún no esté en la fila.
const ELEGIDOS: RegExp[] = [
  /fit me.*dewy/i,
  /halo glow.*skin tint/i,
  /infall?ible.*fresh wear/i,
  /marsh ?mell?ow.*primer/i,
  // El primer es de las fichas que más salen en Google; los otros tres ya estaban
  // enlazados en el inicio anterior. El inicio les pasa fuerza: mantener 8, no 4.
  /power grip.*matte/i,
  /mighty patch/i,
  /on-the-glow.*blush/i,
  /hydro-?star/i,
];

export function favoritosSemana(productos: Producto[], cuantos = 8): Favorito[] {
  const tonos = new Map<string, number>();
  for (const p of productos)
    if (p.categoria === "Base")
      tonos.set(claveVariante(p), (tonos.get(claveVariante(p)) || 0) + 1);

  const sel: Producto[] = [];
  const claves = new Set<string>();
  const meter = (p?: Producto) => {
    if (!p || sel.length >= cuantos || !p.precio_mxn || claves.has(claveVariante(p))) return;
    claves.add(claveVariante(p));
    sel.push(p);
  };
  for (const rx of ELEGIDOS)
    meter(productos.filter((p) => rx.test(p.nombre)).sort((a, b) => b.stock - a.stock)[0]);
  // Repuestos: maquillaje (no accesorios), primero de marcas que faltan.
  const resto = productos.filter((p) => p.categoria !== "Accesorios");
  for (const p of resto) if (!sel.some((s) => s.marcaNorm === p.marcaNorm)) meter(p);
  for (const p of resto) meter(p);

  return sel.map((p) => ({
    ...p,
    tonos: p.categoria === "Base" ? tonos.get(claveVariante(p)) || 1 : 1,
  }));
}
