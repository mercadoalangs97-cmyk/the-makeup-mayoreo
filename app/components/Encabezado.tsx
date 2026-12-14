"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useCart } from "../lib/cart";
import WppLink from "./WppLink";
import { ENVIO_AMAREA_GRATIS_DESDE, WPP, fmx } from "../lib/lotes";
import s from "./marca.module.css";

export type Seccion = "inicio" | "amarea" | "mayoreo" | "landing";

const MENU = [
  { t: "Por pieza", h: "/amarea" },
  { t: "Mayoreo", h: "/mayoreo" },
  { t: "Cómo comprar", h: "/#como" },
  { t: "Reseñas", h: "/#resenas" },
  { t: "Preguntas", h: "/#faq" },
];

// Encabezado único del sitio. En AMARÉA lleva buscador en vez de WhatsApp.
export default function Encabezado({
  seccion = "landing",
  conResenas = true,
}: {
  seccion?: Seccion;
  conResenas?: boolean;
}) {
  const ruta = usePathname() || "/";
  const esCatalogo = seccion === "amarea";
  const { count, openCart } = useCart();
  const [abierto, setAbierto] = useState(false);
  const menu = MENU.filter((m) => conResenas || m.h !== "/#resenas");

  return (
    <>
    <header className={s.header}>
      <div className={s.headerInner}>
        <button
          className={s.hamb}
          aria-label={abierto ? "Cerrar menú" : "Abrir menú"}
          aria-expanded={abierto}
          aria-controls="menu-inicio"
          onClick={() => setAbierto((v) => !v)}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            {abierto ? <path d="M5 5l14 14M19 5L5 19" /> : <path d="M3 7h18M3 12h18M3 17h18" />}
          </svg>
        </button>
        <Link href="/" className={s.logo}>THE MAKEUP</Link>
        <div id="menu-inicio" className={s.menu + (abierto ? " " + s.menuAbierto : "")}>
          {menu.map((m) => (
            <Link key={m.h} href={m.h} aria-current={ruta.startsWith(m.h) ? "page" : undefined} onClick={() => setAbierto(false)}>{m.t}</Link>
          ))}
        </div>
        <div className={s.headerAcc}>
          {esCatalogo ? (
            <button
              className={s.carrito}
              onClick={() => {
                // El buscador vive en el catálogo; desde una ficha se va para allá.
                if (ruta === "/amarea") window.dispatchEvent(new Event("amarea-toggle-search"));
                else window.location.href = "/amarea?ver=buscar";
              }}
              aria-label="Buscar productos"
            >
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="11" cy="11" r="7" /><path d="M21 21l-4.35-4.35" />
              </svg>
            </button>
          ) : (
          <WppLink
            href={`https://wa.me/${WPP}?text=${encodeURIComponent("Hola! Me interesa un producto")}`}
            fuente="whatsapp_header"
            className={s.btnVino + " " + s.wppHeader}
          >
            Escríbenos por WhatsApp
          </WppLink>
          )}
          <button className={s.carrito} onClick={openCart} aria-label={`Abrir carrito${count ? `, ${count} artículos` : ""}`}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="9" cy="21" r="1" /><circle cx="20" cy="21" r="1" />
              <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
            </svg>
            {count > 0 && <span>{count}</span>}
          </button>
        </div>
      </div>
    </header>
    {seccion === "amarea" && (
      <div className={s.seccion + " " + s.seccionRoja}>
        <span className={s.mano}>AMARÉA</span><b>Envío GRATIS desde {fmx(ENVIO_AMAREA_GRATIS_DESDE)}</b> en piezas sueltas
      </div>
    )}
    {seccion === "mayoreo" && (
      <div className={s.seccion + " " + s.seccionAzul}>
        <span className={s.mano}>Mayoreo</span><b>Envíos a todo México</b>, según tu código postal
      </div>
    )}
    </>
  );
}
