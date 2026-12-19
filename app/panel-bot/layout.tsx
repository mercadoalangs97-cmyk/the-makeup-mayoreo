import type { Metadata, Viewport } from "next";

// Panel interno: fuera de buscadores.
// Instalable como app en el celular (18-dic-2026): ícono propio y abre sin la barra del navegador.
export const metadata: Metadata = {
  title: "Panel del bot · The Makeup", robots: { index: false, follow: false },
  manifest: "/panel.webmanifest",
  appleWebApp: { capable: true, title: "TM Panel", statusBarStyle: "black-translucent" },
  icons: { apple: "/panel-apple.png" },
};
export const viewport: Viewport = { themeColor: "#B01E3A" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
