import { NextResponse } from "next/server";
import { tokenFacturaValido } from "../../lib/factura";
import { facturar } from "../../lib/autofactura";
import { USOS_CFDI, REGIMENES_FISCALES } from "../../lib/facturama";

// La clienta genera su factura desde la liga firmada (18-dic-2026). Timbra un CFDI REAL.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  let b: Record<string, string>;
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }
  const id = String(b.id || "").trim().toUpperCase();
  if (!id || !tokenFacturaValido(id, b.t)) {
    return NextResponse.json({ error: "Esta liga no es válida. Pídenos una nueva por WhatsApp." }, { status: 403 });
  }
  const receptor = {
    rfc: String(b.rfc || "").trim().toUpperCase(),
    nombre: String(b.nombre || "").trim().replace(/\s+/g, " "),
    regimen: String(b.regimen || ""),
    uso: String(b.uso || ""),
    cp: String(b.cp || "").replace(/\D/g, ""),
  };
  const email = String(b.email || "").trim();
  if (receptor.nombre.length < 3) return NextResponse.json({ error: "Escribe tu nombre como aparece en tu constancia." }, { status: 400 });
  if (receptor.cp.length !== 5) return NextResponse.json({ error: "El código postal fiscal debe tener 5 dígitos." }, { status: 400 });
  if (!REGIMENES_FISCALES.some((r) => r.clave === receptor.regimen)) return NextResponse.json({ error: "Elige tu régimen fiscal." }, { status: 400 });
  if (!USOS_CFDI.some((u) => u.clave === receptor.uso)) return NextResponse.json({ error: "Elige el uso del CFDI." }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "Escribe un correo válido para mandarte la factura." }, { status: 400 });
  const r = await facturar(id, receptor, email);
  return NextResponse.json(r.ok ? { ok: true, uuid: r.uuid } : { error: r.error }, { status: r.ok ? 200 : r.status || 500 });
}
