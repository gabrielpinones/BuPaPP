import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export const LEGAL_UPDATED_ISO = "2026-12-11";
export const LEGAL_UPDATED_LABEL = "11 de diciembre de 2026";

export const proseClass =
  "space-y-3 leading-7 [&_a]:font-medium [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4 [&_a:hover]:text-route [&_h3]:pt-3 [&_h3]:text-base [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:space-y-1.5 [&_ol]:pl-6 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-6";

const linkFocus =
  "rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export interface LegalSection {
  id: string;
  title: string;
  body: ReactNode;
}

interface LegalDocumentProps {
  title: string;
  summary: string;
  sections: readonly LegalSection[];
  className?: string;
}

export function LegalDocument({
  title,
  summary,
  sections,
  className,
}: LegalDocumentProps) {
  return (
    <article className={cn("mx-auto w-full max-w-[70ch]", className)}>
      <header className="border-b border-border pb-8">
        <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
          {title}
        </h1>
        <p className="mt-4 text-lg leading-7 text-muted-foreground">{summary}</p>
        <p className="mt-4 text-sm text-muted-foreground">
          Última actualización:{" "}
          <time dateTime={LEGAL_UPDATED_ISO}>{LEGAL_UPDATED_LABEL}</time>
        </p>
      </header>

      <nav
        aria-label="Contenido"
        className="mt-8 rounded-xl border border-border bg-card p-5 text-card-foreground"
      >
        <p className="text-sm font-semibold">En este documento</p>
        <ol className="mt-3 list-decimal space-y-1.5 pl-6 text-sm marker:text-muted-foreground">
          {sections.map((section) => (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                className={cn(
                  "underline-offset-4 hover:text-route hover:underline",
                  linkFocus,
                )}
              >
                {section.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="mt-10 space-y-10">
        {sections.map((section, index) => (
          <section
            key={section.id}
            id={section.id}
            aria-labelledby={`${section.id}-titulo`}
            className="scroll-mt-24"
          >
            <h2
              id={`${section.id}-titulo`}
              className="text-xl font-semibold tracking-tight"
            >
              {index + 1}. {section.title}
            </h2>
            <div className={cn("mt-3", proseClass)}>{section.body}</div>
          </section>
        ))}
      </div>
    </article>
  );
}
