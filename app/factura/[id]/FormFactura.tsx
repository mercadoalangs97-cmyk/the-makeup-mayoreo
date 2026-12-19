"use client";

import { useState } from "react";
import { REGIMENES_FISCALES, USOS_CFDI } from "../../lib/facturama";

export default function FormFactura({ id, token, email }: { id: string; token: string; email: string }) {
  const [f, setF] = useState({ rfc: "", nombre: "", cp: "", regimen: "", uso: "G03", email });
  const [estado, setEstado] = useState<"idle" | "enviando" | "ok">("idle");
  const [msg, setMsg] = useState("");
  const [uuid, setUuid] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    if (!/^[A-ZÑ&]{3,4}\d{6}[A-Z\d]{3}$/i.test(f.rfc.trim())) return setMsg("Revisa tu RFC: debe ser como en tu constancia.");
    if (f.cp.replace(/\D/g, "").length !== 5) return setMsg("El código postal fiscal lleva 5 dígitos.");
    if (!window.confirm(`¿Generar tu factura a nombre de ${f.nombre.trim().toUpperCase()} (${f.rfc.trim().toUpperCase()})?\n\nUna vez generada ya no se puede cambiar.`)) return;
    setEstado("enviando");
    try {
      const r = await fetch("/api/factura", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, t: token, ...f }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.ok) { setUuid(d.uuid || ""); setEstado("ok"); return; }
      setMsg(d.error || "No se pudo generar la factura. Intenta de nuevo.");
    } catch {
      setMsg("Error de conexión. Revisa tu internet e intenta de nuevo.");
    }
    setEstado("idle");
  }

  if (estado === "ok") {
    return (
      <div className="fac-ok">
        <h2>¡Listo, tu factura se generó! 🧾</h2>
        <p>Te la mandamos a <b>{f.email}</b> con el PDF y el XML.</p>
        {uuid && <p className="fac-uuid">Folio fiscal (UUID): {uuid}</p>}
      </div>
    );
  }
  return (
    <form className="fac-form" onSubmit={enviar}>
      <div className="fac-aviso">⚠️ Copia tus datos <b>tal cual</b> de tu Constancia de Situación Fiscal (nombre, RFC, régimen y código postal), o el SAT la rechaza.</div>
      <label>RFC<input value={f.rfc} onChange={set("rfc")} maxLength={13} placeholder="ABCD010101XX0" style={{ textTransform: "uppercase" }} required /></label>
      <label>Nombre completo (como en tu constancia)<input value={f.nombre} onChange={set("nombre")} required /></label>
      <label>Código postal fiscal<input value={f.cp} onChange={set("cp")} inputMode="numeric" maxLength={5} placeholder="00000" required /></label>
      <label>Régimen fiscal
        <select value={f.regimen} onChange={set("regimen")} required>
          <option value="">Elige el de tu constancia…</option>
          {REGIMENES_FISCALES.map((r) => <option key={r.clave} value={r.clave}>{r.clave} · {r.nombre}</option>)}
        </select>
      </label>
      <label>Uso del CFDI
        <select value={f.uso} onChange={set("uso")} required>
          {USOS_CFDI.map((u) => <option key={u.clave} value={u.clave}>{u.clave} · {u.nombre}</option>)}
        </select>
      </label>
      <label>Correo para mandarte la factura<input type="email" value={f.email} onChange={set("email")} required /></label>
      <p className="fac-peq">¿Facturas a una empresa? Escríbenos por WhatsApp con tu constancia y la generamos nosotros.</p>
      {msg && <p className="co-error">{msg}</p>}
      <button className="cot-btn" type="submit" disabled={estado === "enviando"}>{estado === "enviando" ? "Generando tu factura…" : "Generar mi factura"}</button>
    </form>
  );
}
