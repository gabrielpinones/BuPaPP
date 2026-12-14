import { pageMetadata } from "@/lib/seo";

import { Faq } from "@/components/landing/Faq";
import { Features } from "@/components/landing/Features";
import { FinalCta } from "@/components/landing/FinalCta";
import { Hero } from "@/components/landing/Hero";
import { Screenshots } from "@/components/landing/Screenshots";

export const metadata = pageMetadata({
  title: "VoyBus · Buses de Antofagasta en tiempo real",
  absoluteTitle: true,
  description:
    "Mira en el mapa los buses de Antofagasta en tiempo real, pide la parada desde el teléfono y recibe un aviso cuando tu paradero sea el próximo.",
  path: "/",
});

export default function Home() {
  return (
    <main id="contenido" tabIndex={-1} className="flex-1 focus:outline-none">
      <Hero />
      <Features />
      <Screenshots />
      <Faq />
      <FinalCta />
    </main>
  );
}
