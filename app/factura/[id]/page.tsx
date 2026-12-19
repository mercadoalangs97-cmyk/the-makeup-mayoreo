import type { Metadata } from "next";
import SiteHeader from "../../components/SiteHeader";
import SiteFooter from "../../components/SiteFooter";
import { tokenFacturaValido } from "../../lib/factura";
import { autofacturaDe } from "../../lib/autofactura";
import { facturamaConfigurado } from "../../lib/facturama";
import { fmx, WPP } from "../../lib/lotes";
import FormFactura from "./FormFactura";

// Autofactura (18-dic-2026): liga personal y firmada, NO se indexa.
export const metadata: Metadata = { title: "Generar mi factura · The Makeup", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ t?: string }> };

export default async function FacturaPage({ params, searchParams }: Props) {
  const { id: crudo } = await params;
  const { t } = await searchParams;
  const id = decodeURIComponent(crudo).trim().toUpperCase();
  const valida = tokenFacturaValido(id, t);
  const a = valida ? await autofacturaDe(id) : null;
  const wa = `https://wa.me/${WPP}?text=${encodeURIComponent(`Hola, necesito ayuda con la factura de mi compra ${id}`)}`;

  let cuerpo: React.ReactNode;
  if (!valida || !a) {
    cuerpo = <p className="fac-nota">Esta liga no es válida o está incompleta. <a href={wa}>Pídenos una nueva por WhatsApp</a>.</p>;
  } else if (a.estado === "facturada") {
    cuerpo = <div className="fac-ok"><h2>Esta compra ya tiene factura ✅</h2><p>{a.texto} Si no la ves, revisa tu carpeta de spam o <a href={wa}>escríbenos</a>.</p></div>;
  } else if (a.estado !== "puede") {
    cuerpo = <p className="fac-nota">{a.texto} {a.estado !== "sin-pagar" && <a href={wa}>Escríbenos por WhatsApp</a>}</p>;
  } else if (!facturamaConfigurado()) {
    cuerpo = <p className="fac-nota">La facturación en línea estará lista muy pronto. Mientras, <a href={wa}>mándanos tu constancia por WhatsApp</a> y te la generamos.</p>;
  } else {
    cuerpo = (
      <>
        <p className="fac-nota">
          Compra <b>{id}</b> · Total {fmx(a.cobrado)} (IVA incluido)<br />{a.texto}
        </p>
        <FormFactura id={id} token={t || ""} email={a.email} />
      </>
    );
  }

  return (
    <>
      <SiteHeader variant="mayoreo" />
      <main className="fac-main">
        <h1 className="serif">Generar mi factura</h1>
        {cuerpo}
      </main>
      <SiteFooter />
    </>
  );
}
