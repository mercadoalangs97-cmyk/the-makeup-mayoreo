"use client";

import Link from "next/link";
import { useState } from "react";
import { useCart } from "../lib/cart";
import WppLink from "../components/WppLink";
import { WPP } from "../lib/lotes";
import s from "./inicio.module.css";

const MENU = [
  { t: "Por pieza", h: "/amarea" },
  { t: "Mayoreo", h: "/mayoreo" },
  { t: "Cómo comprar", h: "/#como" },
  { t: "Reseñas", h: "/#resenas" },
  { t: "Preguntas", h: "/#faq" },
];

export default function EncabezadoInicio({ conResenas }: { conResenas: boolean }) {
  const { count, openCart } = useCart();
  const [abierto, setAbierto] = useState(false);
  const menu = MENU.filter((m) => conResenas || m.h !== "/#resenas");

  return (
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
            <Link key={m.h} href={m.h} onClick={() => setAbierto(false)}>{m.t}</Link>
          ))}
        </div>
        <div className={s.headerAcc}>
          <WppLink
            href={`https://wa.me/${WPP}?text=${encodeURIComponent("Hola! Me interesa un producto")}`}
            fuente="whatsapp_header"
            className={s.btnVino + " " + s.wppHeader}
          >
            Escríbenos por WhatsApp
          </WppLink>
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
  );
}
