import type { Metadata, Viewport } from "next";
import { Geologica } from "next/font/google";
import { DesignArrives } from "@/design/arrive";
import { Arrive } from "@/kit/Arrive";
import { Shell } from "./chrome";
import { LanguageRuntime } from "./language";
import { card, product } from "./product";
import "./globals.css";

/** SHRP cuts the corners of the letters: soft while two photos do not match, sharp when they do. */
const geologica = Geologica({ subsets: ["latin"], axes: ["SHRP", "CRSV", "slnt"], display: "swap", variable: "--geologica" });

const title = `${product.name} — ${product.headline.replace(/\.$/, "")}`;
export const metadata: Metadata = {
  metadataBase: new URL(product.url),
  title,
  description: product.guide,
  alternates: { canonical: "/" },
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml", sizes: "any" }], apple: "/icons/apple.png" },
  openGraph: { title, description: product.guide, url: product.url, siteName: product.name, type: "website", images: [card] },
  twitter: { card: "summary_large_image", images: [card.url] },
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e8e6e4" },
    { media: "(prefers-color-scheme: dark)", color: "#1f0a0d" },
  ],
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={geologica.variable} suppressHydrationWarning>
      <head>
        <DesignArrives here="new" />
      </head>
      <body>
        <Arrive />
        <Shell>{children}</Shell>
        <LanguageRuntime />
      </body>
    </html>
  );
}
