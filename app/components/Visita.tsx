"use client";

import { useEffect } from "react";
import { conRefWpp, guardarOrigen } from "../lib/origenCliente";

// Registra UNA vez por sesión de dónde llegó la persona. Se dispara después
// de que la página ya pintó, para no tocar la velocidad (LCP).
export default function Visita() {
  useEffect(() => {
    try {
      if (sessionStorage.getItem("amarea_visita")) return;
      sessionStorage.setItem("amarea_visita", "1");
    } catch {
      return; // sin sessionStorage no medimos, para no contar de más
    }
    const landing = location.pathname + location.search;
    const enviar = () => {
      fetch("/api/visita", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          referrer: document.referrer || "",
          landing,
        }),
        keepalive: true,
      })
        .then((r) => r.json())
        .then((d) => guardarOrigen(d?.fuente, landing))
        .catch(() => {});
    };
    const w = window as unknown as { requestIdleCallback?: (cb: () => void) => void };
    if (typeof w.requestIdleCallback === "function") w.requestIdleCallback(enviar);
    else setTimeout(enviar, 1200);
  }, []);

  // Todos los enlaces del sitio a nuestro WhatsApp (WppLink o directos) llevan
  // la referencia de origen. Se pone al tocarlos, sin cambiar lo que se ve.
  useEffect(() => {
    const alTocar = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="https://wa.me/"]');
      if (!a) return;
      const href = conRefWpp(a.href);
      if (href !== a.href) a.href = href;
    };
    document.addEventListener("click", alTocar, true);
    document.addEventListener("auxclick", alTocar, true);
    return () => {
      document.removeEventListener("click", alTocar, true);
      document.removeEventListener("auxclick", alTocar, true);
    };
  }, []);
  return null;
}
