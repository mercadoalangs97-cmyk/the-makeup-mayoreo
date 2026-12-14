"use client";

import { useEffect, useRef, useState } from "react";

const SITIO = "https://www.themakeup.com.mx";

/** Link a /opinar. Sin nombre sirve para cualquiera; con nombre, la página la saluda y ya viene escrito. */
export function linkOpinion(nombre = "", compra = ""): string {
  const p = new URLSearchParams();
  if (nombre.trim()) p.set("n", nombre.trim().slice(0, 40));
  if (compra.trim()) p.set("c", compra.trim().slice(0, 80));
  const q = p.toString().replace(/\+/g, "%20");
  return `${SITIO}/opinar${q ? `?${q}` : ""}`;
}

/** Ventana "Link de opinión" (Alan, 14-dic-2026): solo genera el link para compartirlo por donde sea; no manda nada. */
export default function LinkOpinion({ nombre: n0 = "", compra: c0 = "", cerrar }: { nombre?: string; compra?: string; cerrar: () => void }) {
  const [nombre, setNombre] = useState(n0);
  const [compra, setCompra] = useState(c0);
  const [copiado, setCopiado] = useState<"" | "link" | "mensaje" | "error">("");
  const campoLink = useRef<HTMLInputElement>(null);
  const link = linkOpinion(nombre, compra);
  const pila = nombre.trim().split(/\s+/)[0] || "";
  const mensaje = `Hola${pila ? ` ${pila}` : ""} 🩷 ¿Cómo te fue con tu pedido? Si nos regalas un minuto para dejarnos tu opinión aquí, nos ayudas muchísimo: ${link}`;

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") cerrar(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [cerrar]);

  async function copiar(que: "link" | "mensaje") {
    try {
      await navigator.clipboard.writeText(que === "link" ? link : mensaje);
      setCopiado(que);
    } catch {
      setCopiado("error");
      campoLink.current?.select();
    }
  }

  return (
    <div className="pb-op-fondo" onClick={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
      <div className="pb-op" role="dialog" aria-modal="true" aria-label="Link de opinión">
        <div className="pb-op-top"><b>⭐ Link para pedir opinión</b><button onClick={cerrar} aria-label="Cerrar">✕</button></div>
        <p>Copia el link y mándalo por donde quieras. Desde aquí no se le envía nada a nadie.</p>
        <label>Nombre (opcional)<input value={nombre} maxLength={40} placeholder="Karla" onChange={(e) => { setNombre(e.target.value); setCopiado(""); }} /></label>
        <label>Qué compró (opcional)<input value={compra} maxLength={80} placeholder="Lote de 10 piezas" onChange={(e) => { setCompra(e.target.value); setCopiado(""); }} /></label>
        <label>Link<input ref={campoLink} readOnly value={link} onFocus={(e) => e.target.select()} /></label>
        <div className="pb-op-acc">
          <button className="fuerte" onClick={() => copiar("link")}>{copiado === "link" ? "✅ Link copiado" : "📋 Copiar link"}</button>
          <button onClick={() => copiar("mensaje")}>{copiado === "mensaje" ? "✅ Mensaje copiado" : "💬 Copiar con mensaje"}</button>
          <a href={link} target="_blank" rel="noreferrer">Ver página</a>
        </div>
        {copiado === "error" && <p>No se pudo copiar solo: el link ya quedó seleccionado, cópialo a mano.</p>}
      </div>
      <style jsx global>{`
        .pb-op-fondo { position: fixed; inset: 0; z-index: 50; background: #0006; display: grid; place-items: center; padding: 16px; }
        .pb-op { width: min(440px, 100%); background: #fff; border-radius: 14px; padding: 18px; display: grid; gap: 10px; box-shadow: 0 12px 40px #0003; font-size: 14px; }
        .pb-op p { margin: 0; color: #8a7068; font-size: 13px; }
        .pb-op label { display: grid; gap: 4px; font-size: 13px; }
        .pb-op input { width: 100%; padding: 9px 10px; border: 1px solid #ecd8cf; border-radius: 8px; font-size: 16px; background: #fff; color: inherit; }
        .pb-op-top { display: flex; justify-content: space-between; align-items: center; font-size: 16px; }
        .pb-op-top button { border: 0; background: none; font-size: 16px; padding: 6px; cursor: pointer; }
        .pb-op-acc { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
        .pb-op-acc button { padding: 9px 14px; border: 1px solid #ecd8cf; border-radius: 8px; background: #fff; cursor: pointer; color: inherit; }
        .pb-op-acc .fuerte { background: #9e5550; border-color: #9e5550; color: #fff; }
        .pb-op-acc a { font-size: 13px; color: #9e5550; }
      `}</style>
    </div>
  );
}
