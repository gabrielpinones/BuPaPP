import { pageMetadata } from "@/lib/seo";
import { LegalDocument } from "@/components/legal/LegalDocument";
import { termsSections, termsSummary } from "@/content/legal/terminos";

export const metadata = pageMetadata({
  title: "Términos y condiciones",
  description:
    "Condiciones para usar VoyBus en Antofagasta: cuentas y roles, usos prohibidos, límites de responsabilidad sobre horarios y paradas, y ley aplicable.",
  path: "/terminos",
});

export default function TerminosPage() {
  return (
    <main id="contenido" className="w-full px-4 py-12 sm:px-6 sm:py-16">
      <LegalDocument
        title="Términos y condiciones"
        summary={termsSummary}
        sections={termsSections}
      />
    </main>
  );
}
