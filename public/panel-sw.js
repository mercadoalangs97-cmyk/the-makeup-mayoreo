/* Service worker del panel del bot (18-dic-2026): solo para avisos al celular y para que se pueda instalar como app.
   No guarda nada en caché: el panel siempre se ve con datos frescos. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { cuerpo: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.titulo || "The Makeup · Panel", {
    body: d.cuerpo || "",
    tag: d.tag || "panel",
    renotify: true,
    icon: "/panel-icono-192.png",
    badge: "/panel-insignia.png", // silueta blanca sobre transparente: Android solo pinta la forma
    vibrate: [200, 100, 200],
    data: { url: d.url || "/panel-bot" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/panel-bot", self.location.origin).href;
  e.waitUntil((async () => {
    const abiertas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of abiertas) {
      if (c.url.includes("/panel-bot")) { await c.focus(); if ("navigate" in c) await c.navigate(url); return; }
    }
    await self.clients.openWindow(url);
  })());
});
