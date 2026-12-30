import type { Metadata } from "next";
import { fetchProductosTienda } from "./lib/productosTienda";
import { favoritosSemana } from "./lib/favoritos";
import { opinionesPublicadas } from "./lib/opiniones";
import { lotesAgotados } from "./lib/disponibilidad";
import { SITE_URL } from "./lib/site";
import Inicio from "./inicio/Inicio";

export const metadata: Metadata = {
  // ≤60 caracteres: arriba de eso Google y Bing lo cortan.
  title: "Maquillaje por pieza en CDMX · e.l.f, NYX, Maybelline",
  description:
    "Compra tus marcas de beauty favoritas por pieza: e.l.f, NYX, Maybelline, L'Oréal y más. Envío a todo México, pago seguro.",
  alternates: { canonical: SITE_URL },
};

// La portada se guarda hecha y se refresca cada 60 s: el servidor contesta al
// instante en vez de consultar el inventario en cada visita. El stock puede
// verse hasta 1 min viejo, pero /api/checkout revalida existencias antes de
// cobrar, así que nunca se vende algo que ya no hay.
export const revalidate = 60;

export default async function Home() {
  const [{ productos }, opiniones, agotados] = await Promise.all([
    fetchProductosTienda(),
    opinionesPublicadas(3),
    lotesAgotados(),
  ]);
  return (
    <Inicio
      favoritos={favoritosSemana(productos)}
      opiniones={opiniones}
      agotados={agotados}
    />
  );
}
