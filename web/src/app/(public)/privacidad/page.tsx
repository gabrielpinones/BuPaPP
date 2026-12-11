import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal/LegalDocument";
import { privacySections, privacySummary } from "@/content/legal/privacidad";

export const metadata: Metadata = {
  title: "Política de privacidad",
  description:
    "Qué datos personales guarda VoyBus, para qué los usa, con qué servicios externos los comparte, cuánto los conserva y cómo puedes pedir su eliminación.",
  alternates: { canonical: "/privacidad" },
};

export default function PrivacidadPage() {
  return (
    <main className="px-4 py-12 sm:px-6 sm:py-16">
      <LegalDocument
        title="Política de privacidad"
        summary={privacySummary}
        sections={privacySections}
      />
    </main>
  );
}
