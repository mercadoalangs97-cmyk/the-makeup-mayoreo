"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { fmx } from "../lib/lotes";
import { useCart } from "../lib/cart";
import { mayoreoDeFila } from "../lib/mayoreo";
import { imgOpt } from "../lib/img";
import {
  nombreDisplay,
  nombreCorto,
  claveVariante,
  type Producto,
} from "../lib/productos";
import { gaSearch } from "../lib/analytics";
import RepetirPedido from "../components/RepetirPedido";

// Normaliza para búsqueda tolerante: minúsculas, sin acentos, signos → espacio.
function norm(s: string): string {
  return (s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

type Orden = "destacados" | "precio-asc" | "precio-desc";
const PER_PAGE = 24;

export default function ShopClient({
  productos,
  categorias,
  marcas,
  error,
}: {
  productos: Producto[];
  categorias: string[];
  marcas: string[];
  error: string | null;
}) {
  const { add } = useCart();
  const [cat, setCat] = useState<string>("Todas");
  const [marca, setMarca] = useState<string>("Todas");
  const [query, setQuery] = useState<string>("");
  const [buscarOpen, setBuscarOpen] = useState<boolean>(false);
  const [filtrosDrawerOpen, setFiltrosDrawerOpen] = useState<boolean>(false);
  const [orden, setOrden] = useState<Orden>("destacados");
  const [pagina, setPagina] = useState<number>(1);
  const searchRef = useRef<HTMLInputElement>(null);

  // El botón 🔍 del encabezado abre/cierra la barra de búsqueda.
  useEffect(() => {
    function onToggle() {
      setBuscarOpen((v) => {
        const nv = !v;
        if (nv) setTimeout(() => searchRef.current?.focus(), 60);
        return nv;
      });
    }
    window.addEventListener("amarea-toggle-search", onToggle);
    return () => window.removeEventListener("amarea-toggle-search", onToggle);
  }, []);

  // ?ver=filtros abre el panel de filtros; ?ver=buscar, el buscador.
  useEffect(() => {
    const ver = new URLSearchParams(window.location.search).get("ver");
    if (ver === "filtros") setFiltrosDrawerOpen(true);
    if (ver === "buscar") {
      setBuscarOpen(true);
      setTimeout(() => searchRef.current?.focus(), 60);
    }
  }, []);

  // Búsqueda inicial desde ?q= (SearchAction de Google + búsquedas compartibles).
  useEffect(() => {
    if (typeof window === "undefined") return;
    const q = new URLSearchParams(window.location.search).get("q");
    if (q) {
      setQuery(q);
      setBuscarOpen(true);
    }
  }, []);

  // GA4/Meta: evento "search" con debounce (mide qué busca la gente).
  useEffect(() => {
    if (!query.trim()) return;
    const t = setTimeout(() => gaSearch(query), 900);
    return () => clearTimeout(t);
  }, [query]);

  // Agrupa SOLO las bases por tono: una tarjeta por base (con su número de tonos).
  // Los demás productos quedan igual. Cada tono conserva su propia ficha/URL (SEO).
  const productosVista = useMemo(() => {
    const conteo = new Map<string, number>();
    const rep = new Map<string, Producto>();
    for (const p of productos) {
      if (p.categoria !== "Base") continue;
      const k = claveVariante(p);
      conteo.set(k, (conteo.get(k) || 0) + 1);
      const cur = rep.get(k);
      const mejor =
        !cur ||
        (p.foto ? 1 : 0) - (cur.foto ? 1 : 0) > 0 ||
        ((p.foto ? 1 : 0) === (cur.foto ? 1 : 0) &&
          (p.stock || 0) > (cur.stock || 0));
      if (mejor) rep.set(k, p);
    }
    const vistos = new Set<string>();
    const out: Array<Producto & { tonos: number }> = [];
    for (const p of productos) {
      if (p.categoria === "Base") {
        const k = claveVariante(p);
        if (vistos.has(k)) continue;
        vistos.add(k);
        out.push({ ...(rep.get(k) || p), tonos: conteo.get(k) || 1 });
      } else {
        out.push({ ...p, tonos: 1 });
      }
    }
    return out;
  }, [productos]);

  const indice = useMemo(
    () =>
      productosVista.map((p) => {
        const spaced = norm(
          [
            nombreDisplay(p),
            p.nombre,
            p.marca,
            p.marcaNorm,
            p.variante,
            p.categoria,
            p.sku,
          ]
            .filter(Boolean)
            .join(" ")
        );
        return { p, spaced, compact: spaced.replace(/ /g, "") };
      }),
    [productosVista]
  );

  const qn = norm(query);
  const filtrados = useMemo(() => {
    let toks = qn ? qn.split(" ").filter((t) => t.length >= 2) : [];
    if (qn && toks.length === 0) toks = [qn.replace(/ /g, "")];
    return indice
      .filter(({ p, spaced, compact }) => {
        const okCat = cat === "Todas" || p.categoria === cat;
        const okMarca = marca === "Todas" || p.marcaNorm === marca;
        const okQ =
          toks.length === 0 ||
          toks.every((t) => spaced.includes(t) || compact.includes(t));
        return okCat && okMarca && okQ;
      })
      .map((x) => x.p);
  }, [indice, cat, marca, qn]);

  const activos = (cat !== "Todas" ? 1 : 0) + (marca !== "Todas" ? 1 : 0);
  const limpiarFiltros = () => {
    setCat("Todas");
    setMarca("Todas");
  };

  const sugMarcas = useMemo(() => {
    if (!qn) return [] as string[];
    return [...new Set(filtrados.map((p) => p.marcaNorm))].slice(0, 5);
  }, [filtrados, qn]);

  const ordenados = useMemo(() => {
    if (orden === "precio-asc")
      return [...filtrados].sort(
        (a, b) => (a.precio_mxn ?? Infinity) - (b.precio_mxn ?? Infinity)
      );
    if (orden === "precio-desc")
      return [...filtrados].sort(
        (a, b) => (b.precio_mxn ?? -Infinity) - (a.precio_mxn ?? -Infinity)
      );
    // Destacados: primero el maquillaje; peines, brochas y esponjas al final.
    return [...filtrados].sort(
      (a, b) =>
        Number(a.categoria === "Accesorios") - Number(b.categoria === "Accesorios")
    );
  }, [filtrados, orden]);

  const totalPaginas = Math.max(1, Math.ceil(ordenados.length / PER_PAGE));
  const pagActual = Math.min(pagina, totalPaginas);
  const visibles = ordenados.slice((pagActual - 1) * PER_PAGE, pagActual * PER_PAGE);

  useEffect(() => {
    setPagina(1);
  }, [qn, cat, marca, orden]);

  function irPagina(n: number) {
    setPagina(n);
    if (typeof window !== "undefined")
      window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function agregar(p: Producto) {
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
    );
  }

  const renderCard = (p: Producto & { tonos?: number }) => {
    const nombre = nombreDisplay(p);
    const multi = (p.tonos ?? 1) > 1;
    // En una base agrupada mostramos el nombre SIN el tono (representa a todos).
    const corto = multi ? p.nombre : nombreCorto(p);
    return (
      <div key={p.sku} className="prod-card">
        <Link href={`/amarea/${p.sku}`} className="prod-link">
          <div className="prod-img">
            {p.foto ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={imgOpt(p.foto, 420)}
                alt={nombre}
                loading="lazy"
                decoding="async"
                width={420}
                height={420}
              />
            ) : (
              <div className="prod-img-ph">💄</div>
            )}
            {multi && <span className="prod-tonos">{p.tonos} tonos</span>}
          </div>
          <div className="prod-marca">{p.marcaNorm}</div>
          <div className="prod-nombre" title={nombre}>
            {corto}
          </div>
          <span className="seo-only">{nombre}</span>
        </Link>
        <div className="prod-bottom">
          <div className="prod-precio serif">
            {p.precio_mxn ? fmx(p.precio_mxn) : "—"}
            {(() => {
              const may = mayoreoDeFila(p);
              return may ? (
                <span className="prod-mayoreo">
                  {may.desde}+ pzas {fmx(may.precio)} c/u
                </span>
              ) : null;
            })()}
          </div>
          {multi ? (
            <Link href={`/amarea/${p.sku}`} className="prod-add">
              Elegir tono
            </Link>
          ) : (
            <button
              className="prod-add"
              onClick={() => agregar(p)}
              aria-label={"Agregar " + p.nombre}
            >
              Agregar
            </button>
          )}
        </div>
      </div>
    );
  };

  // Buscador + sugerencias (compartido por home y catálogo).
  const buscador = (
    <>
      {buscarOpen && (
        <div className="shop-searchbar">
          <span className="shop-search-ico" aria-hidden="true">
            🔍
          </span>
          <input
            ref={searchRef}
            type="search"
            className="shop-search-input"
            placeholder="Buscar producto o marca…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Buscar productos"
          />
          <button
            className="shop-search-clear"
            onClick={() => {
              setQuery("");
              setBuscarOpen(false);
            }}
            aria-label="Cerrar búsqueda"
          >
            ✕
          </button>
        </div>
      )}
      {buscarOpen && query.trim() && (
        <div className="shop-suggest">
          {sugMarcas.length > 0 && (
            <div className="shop-suggest-marcas">
              <span className="shop-suggest-lbl">Marcas:</span>
              {sugMarcas.map((m) => (
                <Link
                  key={m}
                  href={`/amarea?ver=filtros`}
                  className="shop-chip"
                  onClick={() => setBuscarOpen(false)}
                >
                  {m}
                </Link>
              ))}
            </div>
          )}
          {filtrados.slice(0, 5).map((p) => (
            <Link
              key={p.sku}
              href={`/amarea/${p.sku}`}
              className="shop-suggest-item"
              onClick={() => setBuscarOpen(false)}
            >
              <div className="shop-suggest-thumb">
                {p.foto ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={imgOpt(p.foto, 80)} alt="" loading="lazy" />
                ) : (
                  "💄"
                )}
              </div>
              <div className="shop-suggest-info">
                <div className="shop-suggest-name">{nombreCorto(p)}</div>
                <div className="shop-suggest-meta">{p.marcaNorm}</div>
              </div>
              <div className="shop-suggest-price serif">
                {p.precio_mxn ? fmx(p.precio_mxn) : ""}
              </div>
            </Link>
          ))}
          {filtrados.length === 0 && (
            <div className="shop-suggest-empty">
              Sin coincidencias para “{query.trim()}”.
            </div>
          )}
        </div>
      )}
    </>
  );

  return (
    <main>
      <section className="tm-hero tm-hero-chico">
        <div className="tm-hero-in">
          <h1 className="serif">
            Maquillaje original <em>por pieza</em>
          </h1>
          <p>
            e.l.f., NYX, Maybelline, L&apos;Oréal y más, con envío a todo México.
          </p>
          <div className="tm-cats" role="group" aria-label="Categorías">
            {["Todas", ...categorias].map((c) => (
              <button
                key={c}
                className={cat === c ? "on" : ""}
                aria-pressed={cat === c}
                onClick={() => setCat(c)}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="section shop-section">
        {error ? (
          <div className="shop-error">
            <p>⚠️ No pudimos cargar el catálogo en este momento.</p>
            <span>{error}</span>
          </div>
        ) : productos.length === 0 ? (
          <div className="shop-error">
            <p>Aún no hay productos disponibles.</p>
          </div>
        ) : (
          /* ================= CATÁLOGO /amarea: todo paginado + filtros ========= */
          <>
            {buscador}

            {/* DRAWER lateral de filtros */}
            <div
              className={
                "shop-filtros-overlay" + (filtrosDrawerOpen ? " open" : "")
              }
              onClick={() => setFiltrosDrawerOpen(false)}
            ></div>
            <aside
              className={
                "shop-filtros-drawer" + (filtrosDrawerOpen ? " open" : "")
              }
            >
              <div className="shop-filtros-drawer-head">
                <span className="serif">Filtros</span>
                <button
                  className="shop-filtros-x"
                  onClick={() => setFiltrosDrawerOpen(false)}
                  aria-label="Cerrar filtros"
                >
                  ✕
                </button>
              </div>
              <div className="shop-filtros-drawer-body">
                <div className="filter-group">
                  <span className="filter-label">Ordenar por</span>
                  <div className="filters">
                    <button
                      className={
                        "filter-btn" + (orden === "destacados" ? " active" : "")
                      }
                      onClick={() => setOrden("destacados")}
                    >
                      Destacados
                    </button>
                    <button
                      className={
                        "filter-btn" + (orden === "precio-asc" ? " active" : "")
                      }
                      onClick={() => setOrden("precio-asc")}
                    >
                      Precio: menor a mayor
                    </button>
                    <button
                      className={
                        "filter-btn" + (orden === "precio-desc" ? " active" : "")
                      }
                      onClick={() => setOrden("precio-desc")}
                    >
                      Precio: mayor a menor
                    </button>
                  </div>
                </div>
                <div className="filter-group">
                  <span className="filter-label">Categoría</span>
                  <div className="filters">
                    <button
                      className={
                        "filter-btn" + (cat === "Todas" ? " active" : "")
                      }
                      onClick={() => setCat("Todas")}
                    >
                      Todas
                    </button>
                    {categorias.map((c) => (
                      <button
                        key={c}
                        className={"filter-btn" + (cat === c ? " active" : "")}
                        onClick={() => setCat(c)}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="filter-group">
                  <span className="filter-label">Marca</span>
                  <div className="filters">
                    <button
                      className={
                        "filter-btn" + (marca === "Todas" ? " active" : "")
                      }
                      onClick={() => setMarca("Todas")}
                    >
                      Todas
                    </button>
                    {marcas.map((m) => (
                      <button
                        key={m}
                        className={"filter-btn" + (marca === m ? " active" : "")}
                        onClick={() => setMarca(m)}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="shop-filtros-drawer-foot">
                <button
                  className="shop-filtros-limpiar"
                  onClick={limpiarFiltros}
                >
                  Limpiar
                </button>
                <button
                  className="shop-filtros-ver"
                  onClick={() => setFiltrosDrawerOpen(false)}
                >
                  Ver {ordenados.length} productos
                </button>
              </div>
            </aside>

            {/* Recompra en 1 clic (solo aparece si ya compró antes) */}
            <RepetirPedido productos={productos} />

            {/* TOOLBAR: filtros + orden + conteo */}
            <div className="shop-toolbar">
              <button
                className="shop-filtros-btn"
                onClick={() => setFiltrosDrawerOpen(true)}
                aria-label="Abrir filtros"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                >
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <line x1="3" y1="12" x2="21" y2="12" />
                  <line x1="3" y1="18" x2="21" y2="18" />
                </svg>
                Filtros
                {activos > 0 && (
                  <span className="shop-filtros-count">{activos}</span>
                )}
              </button>
              <select
                className="shop-orden"
                value={orden}
                onChange={(e) => setOrden(e.target.value as Orden)}
                aria-label="Ordenar productos"
              >
                <option value="destacados">Ordenar por…</option>
                <option value="precio-asc">Precio: menor a mayor</option>
                <option value="precio-desc">Precio: mayor a menor</option>
              </select>
              <span className="shop-count" style={{ margin: 0 }}>
                {ordenados.length}{" "}
                {ordenados.length === 1 ? "producto" : "productos"}
              </span>
            </div>

            {/* Chips activos */}
            {(activos > 0 || query.trim()) && (
              <div className="shop-chips">
                {query.trim() && (
                  <button className="shop-chip" onClick={() => setQuery("")}>
                    “{query.trim()}” <span aria-hidden="true">✕</span>
                  </button>
                )}
                {cat !== "Todas" && (
                  <button className="shop-chip" onClick={() => setCat("Todas")}>
                    {cat} <span aria-hidden="true">✕</span>
                  </button>
                )}
                {marca !== "Todas" && (
                  <button
                    className="shop-chip"
                    onClick={() => setMarca("Todas")}
                  >
                    {marca} <span aria-hidden="true">✕</span>
                  </button>
                )}
                <button
                  className="shop-chip-clear"
                  onClick={() => {
                    limpiarFiltros();
                    setQuery("");
                  }}
                >
                  Limpiar
                </button>
              </div>
            )}

            {/* GRID paginado */}
            <div className="prod-grid">{visibles.map(renderCard)}</div>

            {ordenados.length === 0 && (
              <p className="shop-empty">
                No encontramos productos con esa búsqueda o filtros. Prueba con
                otra palabra o quita algún filtro.
              </p>
            )}

            {/* Paginación */}
            {totalPaginas > 1 && (
              <div className="shop-paginacion">
                <button
                  disabled={pagActual <= 1}
                  onClick={() => irPagina(pagActual - 1)}
                >
                  ← Anterior
                </button>
                <span>
                  Página {pagActual} de {totalPaginas}
                </span>
                <button
                  disabled={pagActual >= totalPaginas}
                  onClick={() => irPagina(pagActual + 1)}
                >
                  Siguiente →
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}
