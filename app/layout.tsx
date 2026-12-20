import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import Nav from "@/components/Nav";
import SmoothScroll from "@/components/SmoothScroll";
import "./globals.css";

// One family, used across its width axis: condensed to expanded is the type system.
const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
});

const description = "Code, music and graphic design by kapas.";

// The link preview image is app/opengraph-image.png; Next adds its tags to every page.
export const metadata: Metadata = {
  metadataBase: new URL("https://kapas3t.com"),
  title: "kapas",
  description,
  openGraph: { title: "kapas", description, siteName: "kapas", type: "website" },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={archivo.variable}>
      <body>
        <SmoothScroll />
        <Nav />
        {children}
      </body>
    </html>
  );
}
