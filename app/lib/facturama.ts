// Facturama (CFDI 4.0) para The Makeup (18-dic-2026). Copia de lo que ya funciona en Zolven
// (tienda-web/lib/facturama/*), con una diferencia: aquí los precios NO incluyen IVA.
//
// Variables (Vercel, las pone Alan):
//   FACTURAMA_USER, FACTURAMA_PASS   cuenta de María (la emisora la define la cuenta)
//   FACTURAMA_SANDBOX=true           para pruebas (otra cuenta: la de sandbox)
// Sin usuario y contraseña no hace nada: la página dice "escríbenos".

const BASE = () => process.env.FACTURAMA_URL || ((process.env.FACTURAMA_SANDBOX || "false") === "true" ? "https://apisandbox.facturama.mx" : "https://api.facturama.mx");

export function facturamaConfigurado(): boolean {
  return Boolean(process.env.FACTURAMA_USER && process.env.FACTURAMA_PASS);
}

async function req(metodo: "GET" | "POST", ruta: string, body?: unknown): Promise<Record<string, unknown>> {
  const auth = "Basic " + Buffer.from(`${process.env.FACTURAMA_USER}:${process.env.FACTURAMA_PASS}`).toString("base64");
  const r = await fetch(BASE() + ruta, {
    method: metodo,
    headers: { Authorization: auth, "Content-Type": "application/json", Accept: "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  const texto = await r.text();
  if (!r.ok) throw new Error(`Facturama ${r.status}: ${texto.slice(0, 600)}`);
  return texto ? JSON.parse(texto) : {};
}

export type CfdiCreado = { Id: string; Uuid: string | null; Total: number | null };

export async function crearCfdi(payload: unknown): Promise<CfdiCreado> {
  const d = (await req("POST", "/api/3/cfdis", payload)) as { Id: string; Total?: number; Uuid?: string; Complement?: { TaxStamp?: { Uuid?: string } } };
  return { Id: d.Id, Uuid: d.Complement?.TaxStamp?.Uuid ?? d.Uuid ?? null, Total: d.Total ?? null };
}
async function descargar(tipo: "pdf" | "xml", id: string): Promise<string> {
  const d = (await req("GET", `/cfdi/${tipo}/issued/${id}`)) as { Content: string };
  return d.Content; // base64
}
export const pdfBase64 = (id: string) => descargar("pdf", id);
export const xmlBase64 = (id: string) => descargar("xml", id);

// ---------------- CFDI ----------------

/** Datos de María (constancia del 11-dic-2026). El emisor real lo pone la cuenta de Facturama. */
export const EMISORA = { rfc: "SAGA010913KU5", nombre: "MARIA DE LOS ANGELES SANCHEZ GONZALEZ", regimen: "626", cp: "57170" };

/** Clave SAT de cosméticos (decisión de Alan, 18-dic-2026). Se puede cambiar sin tocar código. */
const CLAVE_COSMETICOS = process.env.FACTURAMA_CLAVE_PRODUCTO || "53131619";
const CLAVE_ENVIO = "78102200"; // servicios de envío / mensajería
const CLAVE_COMISION = "01010101"; // genérica del SAT: el cargo por pagar con tarjeta no tiene clave propia

const r2 = (n: number) => Math.round(n * 100) / 100;

export type ReceptorFiscal = { rfc: string; nombre: string; regimen: string; uso: string; cp: string };
export type ConceptoFactura = { descripcion: string; cantidad: number; precioSinIva: number; tipo?: "producto" | "envio" | "comision" };

function concepto(c: ConceptoFactura) {
  const unit = r2(c.precioSinIva);
  const subtotal = r2(unit * c.cantidad);
  const iva = r2(subtotal * 0.16);
  const servicio = c.tipo === "envio" || c.tipo === "comision";
  return {
    ProductCode: c.tipo === "envio" ? CLAVE_ENVIO : c.tipo === "comision" ? CLAVE_COMISION : CLAVE_COSMETICOS,
    UnitCode: servicio ? "E48" : "H87",
    Unit: servicio ? "Unidad de servicio" : "Pieza",
    Description: c.descripcion.slice(0, 1000),
    UnitPrice: unit,
    Quantity: c.cantidad,
    Subtotal: subtotal,
    TaxObject: "02",
    Taxes: [{ Total: iva, Name: "IVA", Base: subtotal, Rate: 0.16, IsRetention: false }],
    Total: r2(subtotal + iva),
  };
}

/** CFDI de ingreso PUE. `formaPago`: 03 transferencia, 04 tarjeta de crédito, 28 débito, 01 efectivo. */
export function construirCfdi(conceptos: ConceptoFactura[], receptor: ReceptorFiscal, formaPago: string) {
  return {
    CfdiType: "I",
    Currency: "MXN",
    ExpeditionPlace: EMISORA.cp,
    PaymentForm: formaPago,
    PaymentMethod: "PUE",
    Exportation: "01",
    Receiver: {
      Rfc: receptor.rfc.trim().toUpperCase(),
      Name: receptor.nombre.trim().toUpperCase(),
      CfdiUse: receptor.uso,
      FiscalRegime: receptor.regimen,
      TaxZipCode: receptor.cp.trim(),
    },
    Items: conceptos.filter((c) => c.cantidad > 0 && c.precioSinIva > 0).map(concepto),
  };
}

/** Total que va a dar el CFDI (para cuadrarlo contra lo cobrado antes de timbrar). */
export function totalCfdi(conceptos: ConceptoFactura[]): number {
  return r2(conceptos.filter((c) => c.cantidad > 0 && c.precioSinIva > 0).map(concepto).reduce((s, x) => s + x.Total, 0));
}

// ---------------- Catálogos y mensajes ----------------

export const REGIMENES_FISCALES: { clave: string; nombre: string }[] = [
  { clave: "626", nombre: "Régimen Simplificado de Confianza (RESICO)" },
  { clave: "612", nombre: "Personas Físicas con Actividades Empresariales y Profesionales" },
  { clave: "625", nombre: "Actividades Empresariales a través de Plataformas Tecnológicas" },
  { clave: "621", nombre: "Incorporación Fiscal" },
  { clave: "605", nombre: "Sueldos y Salarios e Ingresos Asimilados a Salarios" },
  { clave: "606", nombre: "Arrendamiento" },
  { clave: "608", nombre: "Demás ingresos" },
  { clave: "616", nombre: "Sin obligaciones fiscales" },
];

export const USOS_CFDI: { clave: string; nombre: string }[] = [
  { clave: "G01", nombre: "Adquisición de mercancías" },
  { clave: "G03", nombre: "Gastos en general" },
  { clave: "S01", nombre: "Sin efectos fiscales" },
];

/** Persona física: 4 letras + fecha + homoclave. Las empresas (12) no pasan por la liga: llevan retención de ISR. */
export function esRfcPersonaFisica(rfc: string): boolean {
  return /^[A-ZÑ&]{4}\d{6}[A-Z\d]{3}$/i.test(rfc.trim());
}
export function esRfcPersonaMoral(rfc: string): boolean {
  return /^[A-ZÑ&]{3}\d{6}[A-Z\d]{3}$/i.test(rfc.trim());
}

/** Qué dato rechazó el SAT, dicho para la clienta. "" si no es un dato suyo. */
export function mensajeReceptor(detalle: string): string {
  if (/Nombre del receptor|NombreReceptor/i.test(detalle)) return "El SAT no reconoce ese nombre para tu RFC. Cópialo tal cual del campo «Nombre» de tu constancia.";
  if (/DomicilioFiscal|c[oó]digo postal/i.test(detalle)) return "El código postal no coincide con el domicilio fiscal de tu RFC. Revísalo en tu constancia.";
  if (/R[eé]gimen\s*Fiscal|RegimenFiscalReceptor/i.test(detalle)) return "El régimen fiscal no corresponde a tu RFC. Elige el que aparece en tu constancia.";
  if (/Uso\s*CFDI|UsoCFDI|CfdiUse/i.test(detalle)) return "Ese uso del CFDI no es válido para tu régimen. Prueba con G03 (Gastos en general) o S01 (Sin efectos fiscales).";
  if (/\bRfc\b|\bRFC\b/.test(detalle)) return "El SAT no encuentra ese RFC. Revisa que esté bien escrito, como en tu constancia.";
  return "";
}
