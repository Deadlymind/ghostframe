import type { Metadata } from "next";
import { Hero } from "@/home/Hero";
import { Itself } from "@/home/Itself";
import { Outcome } from "@/home/Outcome";
import { Year } from "@/home/Year";
import { product } from "./product";
import "@/home/home.css";

export const metadata: Metadata = { alternates: { canonical: "/" } };

const about = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: product.name,
  url: product.url,
  description: product.guide,
  applicationCategory: "MultimediaApplication",
  operatingSystem: "Any",
  browserRequirements: "Requires JavaScript",
  isAccessibleForFree: true,
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(about) }} />
      <Hero />
      <Year />
      <Itself />
      <Outcome />
    </>
  );
}
