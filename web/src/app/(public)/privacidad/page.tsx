import { pageMetadata } from "@/lib/seo";
import { LegalDocument } from "@/components/legal/LegalDocument";
import { privacySections, privacySummary } from "@/content/legal/privacidad";

export const metadata = pageMetadata({
  title: "Política de privacidad",
  description:
    "Qué datos personales guarda VoyBus, para qué los usa, con qué servicios externos los comparte, cuánto los conserva y cómo puedes pedir su eliminación.",
  path: "/privacidad",
});

export default function PrivacidadPage() {
  return (
    <main id="contenido" className="w-full px-4 py-12 sm:px-6 sm:py-16">
      <LegalDocument
        title="Política de privacidad"
        summary={privacySummary}
        sections={privacySections}
      />
    </main>
  );
}
