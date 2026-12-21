"use client";

/**
 * "🔔 Avisos en este celular" (18-dic-2026). Registra el service worker (con eso el panel se puede instalar como app)
 * y suscribe este navegador a los avisos push (app/lib/push.ts): llegan aunque el panel esté cerrado.
 * En iPhone solo funciona con el panel agregado a la pantalla de inicio y abierto desde su ícono: si no, se explica cómo.
 */
import { useCallback, useEffect, useState } from "react";

type Estado = "cargando" | "sin-soporte" | "iphone-sin-app" | "apagado" | "bloqueado" | "activo";

const b64 = (s: string) => {
  const p = "=".repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + p).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
};

export const registrarSW = () => navigator.serviceWorker.register("/panel-sw.js", { scope: "/panel-bot" });

/** ¿Este navegador ya recibe avisos push? (para no repetir el aviso local mientras el panel está abierto) */
export async function pushActivo(): Promise<boolean> {
  try {
    if (!("serviceWorker" in navigator) || typeof Notification === "undefined" || Notification.permission !== "granted") return false;
    const reg = await navigator.serviceWorker.getRegistration("/panel-bot");
    return Boolean(await reg?.pushManager.getSubscription());
  } catch { return false; }
}

export function AvisosCelular({ token, compacto = false, alCambiar }: { token: string; compacto?: boolean; alCambiar?: (activo: boolean) => void }) {
  const [estado, setEstado] = useState<Estado>("cargando");
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const poner = useCallback((e: Estado) => { setEstado(e); alCambiar?.(e === "activo"); }, [alCambiar]);

  const revisar = useCallback(async () => {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const app = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || typeof Notification === "undefined") {
      poner(ios && !app ? "iphone-sin-app" : "sin-soporte"); return;
    }
    if (Notification.permission === "denied") { poner("bloqueado"); return; }
    const reg = await registrarSW().catch(() => null);
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    poner(sub && Notification.permission === "granted" ? "activo" : "apagado");
  }, [poner]);

  useEffect(() => { void revisar().catch(() => setEstado("sin-soporte")); }, [revisar]);

  const post = (accion: string, suscripcion: PushSubscriptionJSON) =>
    fetch("/api/bot/push", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({
      accion, suscripcion, equipo: navigator.userAgent.slice(0, 120),
    }) }).then((r) => r.json());

  const activar = async () => {
    setOcupado(true); setMsg("");
    try {
      if ((await Notification.requestPermission()) !== "granted") { poner("bloqueado"); return; }
      const { publica } = await fetch("/api/bot/push", { headers: { authorization: `Bearer ${token}` } }).then((r) => r.json());
      if (!publica) { setMsg("Falta configurar las llaves de avisos en el servidor."); return; }
      const reg = await registrarSW();
      const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(publica) });
      const r = await post("guardar", sub.toJSON());
      if (!r.ok) { setMsg(r.error || "No se pudo guardar."); return; }
      poner("activo");
      await post("probar", sub.toJSON());
      setMsg("Listo: te debe llegar un aviso de prueba.");
    } catch (e) { setMsg((e as Error).message || "No se pudo activar."); }
    finally { setOcupado(false); }
  };

  const accion = async (cual: "probar" | "quitar") => {
    setOcupado(true); setMsg("");
    try {
      const reg = await registrarSW();
      const sub = await reg.pushManager.getSubscription();
      if (!sub) { poner("apagado"); return; }
      const r = await post(cual, sub.toJSON());
      if (cual === "quitar") { await sub.unsubscribe(); poner("apagado"); setMsg("Avisos apagados en este celular."); }
      else setMsg(r.ok ? "Enviado: debe llegar en unos segundos." : "No llegó: vuelve a activarlos.");
    } catch (e) { setMsg((e as Error).message); }
    finally { setOcupado(false); }
  };

  if (estado === "cargando" || estado === "sin-soporte") return null;
  return (
    <div className={`av-caja${compacto ? " compacto" : ""}`}>
      {estado === "iphone-sin-app" && (
        <p>🔔 <strong>Para recibir avisos en el iPhone:</strong> toca <strong>Compartir</strong> (el cuadro con la flecha) → <strong>Agregar a inicio</strong>, y abre el panel desde ese ícono. Ahí aparece el botón para activarlos.</p>
      )}
      {estado === "apagado" && (
        <>
          <p>🔔 Recibe un aviso al instante cuando una clienta te escribe y está esperando respuesta, aunque no tengas el panel abierto.</p>
          <button type="button" className="av-btn" disabled={ocupado} onClick={activar}>{ocupado ? "Activando…" : "🔔 Activar avisos en este celular"}</button>
        </>
      )}
      {estado === "bloqueado" && <p>🔕 Los avisos están bloqueados para este sitio. Actívalos en los ajustes del navegador (Notificaciones) y vuelve aquí.</p>}
      {estado === "activo" && (
        <p className="av-fila">✅ <strong>Avisos activos en este celular</strong>
          <button type="button" className="av-btn borde" disabled={ocupado} onClick={() => void accion("probar")}>Probar</button>
          <button type="button" className="av-quitar" disabled={ocupado} onClick={() => void accion("quitar")}>Apagar</button>
        </p>
      )}
      {estado === "activo" && (
        <details style={{ marginTop: 6, fontSize: 13 }}>
          <summary style={{ cursor: "pointer", padding: "6px 0" }}>¿Llegan, pero no aparecen en la pantalla?</summary>
          {/android/i.test(navigator.userAgent) ? (
            <p style={{ margin: "4px 0 0" }}>Deja presionado un aviso de este panel → <strong>Ajustes</strong> (o el engrane) → ponlo en <strong>Alerta</strong> y prende <strong>Mostrar como ventana emergente</strong> (en otros teléfonos: «Mostrar en pantalla»). En Samsung, si no ves esa opción: Ajustes → Notificaciones → Ajustes avanzados → prende <strong>Administrar categorías de notificaciones por aplicación</strong>.</p>
          ) : (
            <p style={{ margin: "4px 0 0" }}>En el iPhone: Ajustes → Notificaciones → busca este panel → prende <strong>Pantalla bloqueada</strong>, <strong>Centro de notificaciones</strong> y <strong>Tiras</strong>. Revisa también que no tengas puesto un modo de Concentración o No molestar.</p>
          )}
        </details>
      )}
      {msg && <p className="av-msg">{msg}</p>}
    </div>
  );
}
