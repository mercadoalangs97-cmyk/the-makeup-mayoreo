import { FORMAS_PAGO, mayus } from "./lib/cobro";
import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { Caveat, Cormorant_Garamond, Jost } from "next/font/google";
import "./globals.css";
import "./rediseno.css";
import { CartProvider } from "./lib/cart";
import { GA_ID, META_PIXEL_ID, GOOGLE_ADS_ID } from "./lib/analytics";
import Visita from "./components/Visita";
import PixelRutas from "./components/PixelRutas";
import { SITE_URL, SITE_NAME, NEGOCIO } from "./lib/site";
import CartDrawer from "./components/CartDrawer";
import Toast from "./components/Toast";
import WppFloat from "./components/WppFloat";
import PopupSuscripcion from "./components/PopupSuscripcion";

// Fuentes AUTO-ALOJADAS por Next: se sirven desde nuestro dominio, sin pedirle
// nada a fonts.googleapis.com. Eso quita ~1.9 s de bloqueo del renderizado en
// móvil y evita el salto de texto al cambiar de fuente (CLS).
const jost = Jost({
  subsets: ["latin"],
  weight: ["300", "400", "500"],
  display: "swap",
  variable: "--font-jost",
});
const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-cormorant",
});

// Acentos "a mano" del rediseño.
const caveat = Caveat({ subsets: ["latin"], weight: ["600"], display: "swap", variable: "--font-caveat" });

// Imagen que aparece al compartir el link (WhatsApp, Facebook, iMessage…).
const OG_IMG =
  "https://yekvehkmgunoafccwmyp.supabase.co/storage/v1/object/public/product-photos/sitio/og-amarea.jpg";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "The Makeup Mayoreo CDMX · Maquillaje al mayoreo y por pieza",
  description:
    "Las mejores marcas de beauty: e.l.f, NYX, Maybelline, L'Oréal y más. Lotes al mayoreo y productos por pieza (AMARÉA). Envío a todo México.",
  keywords: [
    "lotes maquillaje",
    "maquillaje mayoreo",
    "marcas de maquillaje",
    "revendedoras Mexico",
    "e.l.f",
    "NYX",
    "Maybelline",
    "CDMX",
  ],
  openGraph: {
    siteName: "AMARÉA · The Makeup CDMX",
    title: "AMARÉA — Las mejores marcas de beauty a un clic",
    description:
      "Maquillaje 100% original por pieza: e.l.f, NYX, Maybelline, L'Oréal y más. Envío a todo México y pago seguro.",
    url: SITE_URL,
    locale: "es_MX",
    type: "website",
    images: [
      {
        url: OG_IMG,
        width: 1200,
        height: 630,
        alt: "AMARÉA — Maquillaje original, las mejores marcas de beauty",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "AMARÉA — Las mejores marcas de beauty a un clic",
    description:
      "Maquillaje 100% original por pieza. Envío a todo México, pago seguro.",
    images: [OG_IMG],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // lang="es-MX" y no "es" a secas: los buscadores usan el idioma como pista
  // de país, y en "es" genérico competimos contra fuentes de España.
  return (
    <html lang="es-MX" className={`${jost.variable} ${cormorant.variable} ${caveat.variable}`}>
      <head>
        {/* Las fotos viven en Supabase Storage: abrir la conexión desde el
            principio adelanta la carga de la imagen principal (LCP). */}
        <link
          rel="preconnect"
          href="https://yekvehkmgunoafccwmyp.supabase.co"
          crossOrigin=""
        />
      </head>
      <body>
        {/* Google Analytics 4 — carga en todas las páginas (estrategia
            afterInteractive, la forma recomendada por Next.js). */}
        <Script
          src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`}
          strategy="afterInteractive"
        />
        <Script id="ga4-init" strategy="afterInteractive">
          {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', '${GA_ID}');${GOOGLE_ADS_ID ? `\ngtag('config', '${GOOGLE_ADS_ID}');` : ""}`}
        </Script>

        {/* Meta (Facebook) Pixel — solo si hay ID configurado. Al ponerlo en
            NEXT_PUBLIC_META_PIXEL_ID (Vercel), se activa y espeja los eventos. */}
        {META_PIXEL_ID && (
          <>
            <Script id="meta-pixel" strategy="afterInteractive">
              {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq('init', '${META_PIXEL_ID}');fbq('track', 'PageView');`}
            </Script>
            {/* Respaldo para navegadores con JavaScript desactivado. */}
            <noscript>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                height="1"
                width="1"
                style={{ display: "none" }}
                alt=""
                src={`https://www.facebook.com/tr?id=${META_PIXEL_ID}&ev=PageView&noscript=1`}
              />
            </noscript>
            {/* Avisa a Meta de las navegaciones internas (no recargan la pagina). */}
            <PixelRutas />
          </>
        )}

        {/* Datos estructurados del negocio (SEO: Google entiende que eres una
            tienda de maquillaje en México) */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "Store",
              name: SITE_NAME,
              url: SITE_URL,
              description:
                "Tienda de maquillaje original por pieza y lotes al mayoreo: e.l.f, NYX, Maybelline, L'Oréal y Pixi. Envío a todo México.",
              // Logo y knowsAbout son la "credencial" que leen los buscadores
              // de IA para saber de qué es experta esta marca.
              logo: `${SITE_URL}/icon.png`,
              image: OG_IMG,
              knowsAbout: [
                "maquillaje al mayoreo",
                "lotes de maquillaje para revender",
                "maquillaje original importado",
                "e.l.f Cosmetics",
                "NYX Professional Makeup",
                "Maybelline New York",
                "L'Oréal Paris",
                "venta de cosméticos por mayoreo en México",
              ],
              telephone: NEGOCIO.telefono,
              email: NEGOCIO.email,
              address: {
                "@type": "PostalAddress",
                // Sin streetAddress: el domicilio es una casa. Google acepta
                // la dirección a nivel colonia/municipio para un negocio en línea.
                addressLocality: NEGOCIO.ciudad,
                addressRegion: NEGOCIO.estado,
                postalCode: NEGOCIO.cp,
                addressCountry: "MX",
              },
              areaServed: "MX",
              currenciesAccepted: "MXN",
              paymentAccepted: mayus(FORMAS_PAGO),
            }),
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "WebSite",
              name: SITE_NAME,
              url: SITE_URL,
              potentialAction: {
                "@type": "SearchAction",
                target: `${SITE_URL}/amarea?q={search_term_string}`,
                "query-input": "required name=search_term_string",
              },
            }),
          }}
        />

        <CartProvider>
          {children}
          <CartDrawer />
          <WppFloat />
          <Toast />
          <PopupSuscripcion />
          <Visita />
        </CartProvider>
      </body>
    </html>
  );
}
