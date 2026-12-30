/**
 * Lista de productos de la tienda, compartida entre páginas (29-dic-2026).
 *
 * La portada, el catálogo y CADA ficha pedían a la base la lista completa (100 productos, 15 KB) cada vez que se
 * rearmaban: 1,714 veces al día, más de la mitad de lo que bajaba la tienda. Ahora se arma con dos lecturas:
 *  - Lo que vende, siempre fresco (1 KB): qué productos salen, en qué orden, su existencia y su precio.
 *  - Lo que casi no cambia (nombre, foto, descripción…): UNA copia guardada que comparten todas las páginas y
 *    que se renueva sola cada 10 minutos.
 * Lo agotado sale de la lista igual de rápido que antes. Lo que no viene en la copia (producto nuevo, foto nueva o
 * que volvió a tener existencia) se lee en ese momento, así que también aparece igual de rápido.
 *
 * La ficha del producto que se está viendo (fetchProductoPorSku) y el cobro (/api/checkout) NO usan esta copia:
 * leen su existencia directo de la base.
 *
 * Va en su propio archivo porque productos.ts también lo cargan componentes del navegador y next/cache no puede ir ahí.
 */
import { unstable_cache } from "next/cache";
import { createServerSupabase, supabasePublicConfigurado } from "./supabase";
import { COLS_PRODUCTO, normalizaMarca, type Producto } from "./productos";

const COLS_FRESCAS = "sku,precio_mxn,stock,mayoreo_precio,mayoreo_desde";
const SEGUNDOS_COPIA = 600;

type Fila = Omit<Producto, "marcaNorm">;
type Fresca = Pick<Producto, "sku" | "precio_mxn" | "stock" | "mayoreo_precio" | "mayoreo_desde">;

const copiaCompartida = unstable_cache(
  async (): Promise<Fila[]> => {
    const { data, error } = await createServerSupabase()
      .from("productos")
      .select(COLS_PRODUCTO)
      .like("foto", "%product-photos%")
      .gt("stock", 0);
    // Se lanza a propósito: así Next conserva la última copia buena en vez de guardar una lista vacía.
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as Fila[];
  },
  ["productos-tienda", COLS_PRODUCTO],
  { revalidate: SEGUNDOS_COPIA }
);

// Trae los productos elegibles para la tienda AMARÉA:
// con foto del bucket product-photos Y stock > 0.
export async function fetchProductosTienda(): Promise<{
  productos: Producto[];
  error: string | null;
}> {
  if (!supabasePublicConfigurado()) {
    return {
      productos: [],
      error:
        "Falta NEXT_PUBLIC_SUPABASE_ANON_KEY en .env.local (lectura de catalogo).",
    };
  }
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("productos")
    .select(COLS_FRESCAS)
    .like("foto", "%product-photos%")
    .gt("stock", 0)
    .order("categoria", { ascending: true })
    .order("nombre", { ascending: true });
  if (error) return { productos: [], error: error.message };
  const frescas = (data ?? []) as Fresca[];

  try {
    const porSku = new Map((await copiaCompartida()).map((p) => [p.sku, p]));
    const faltan = frescas.map((f) => f.sku).filter((sku) => !porSku.has(sku));
    if (faltan.length) {
      const r = await supabase.from("productos").select(COLS_PRODUCTO).in("sku", faltan);
      if (r.error) throw new Error(r.error.message);
      for (const p of (r.data ?? []) as unknown as Fila[]) porSku.set(p.sku, p);
    }
    const productos = frescas.flatMap((f): Producto[] => {
      const p = porSku.get(f.sku);
      return p ? [{ ...p, ...f, marcaNorm: normalizaMarca(p.marca) }] : [];
    });
    return { productos, error: null };
  } catch (e) {
    return { productos: [], error: (e as Error).message };
  }
}
