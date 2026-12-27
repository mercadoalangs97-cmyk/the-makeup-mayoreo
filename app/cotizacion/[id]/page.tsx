import type { Metadata } from "next";
import { notFound } from "next/navigation";
import SiteHeader from "../../components/SiteHeader";
import SiteFooter from "../../components/SiteFooter";
import CotizacionPago from "./CotizacionPago";
import { datosCotizacion } from "../../lib/cotDatos";

// Cotización personal enviada por WhatsApp: NO debe indexarse.
export const metadata: Metadata = {
  title: "Tu cotización · AMARÉA",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export default async function CotizacionPorId({ params }: Params) {
  const { id } = await params;
  const codigo = decodeURIComponent(id).trim().toUpperCase();

  const c = await datosCotizacion(codigo);
  if (!c) notFound();

  return (
    <>
      <SiteHeader variant="mayoreo" />
      <main className="cot-main">
        <CotizacionPago inicial={c} />
      </main>
      <SiteFooter />
    </>
  );
}
