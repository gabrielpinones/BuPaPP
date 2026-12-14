import Link from "next/link";

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { site } from "@/config/site";
import { faq } from "@/content/faq";

export function Faq() {
  return (
    <section id="preguntas" aria-labelledby="preguntas-title" className="scroll-mt-16 py-20 lg:py-28">
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-5 sm:px-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-16">
        <div>
          <h2
            id="preguntas-title"
            className="text-[clamp(2rem,4.4vw,3.25rem)] leading-[1.02] font-extrabold tracking-[-0.02em]"
          >
            Preguntas frecuentes
          </h2>
          <p className="mt-5 max-w-[36ch] text-lg leading-relaxed text-muted-foreground">
            ¿No está tu pregunta? Escríbenos a{" "}
            <a
              href={`mailto:${site.contactEmail}`}
              className="font-semibold text-foreground underline underline-offset-4 hover:decoration-2"
            >
              {site.contactEmail}
            </a>{" "}
            o revisa la página de{" "}
            <Link href="/soporte" className="font-semibold text-foreground underline underline-offset-4 hover:decoration-2">
              soporte
            </Link>
            .
          </p>
        </div>

        <Accordion type="single" collapsible className="border-y border-border">
          {faq.map((item) => (
            <AccordionItem key={item.id} value={item.id} className="border-border">
              <AccordionTrigger className="min-h-14 items-center py-4 text-lg font-bold hover:no-underline focus-visible:ring-ring/50 [&_[data-slot=accordion-trigger-icon]]:size-5 [&_[data-slot=accordion-trigger-icon]]:text-foreground">
                {item.question}
              </AccordionTrigger>
              <AccordionContent className="max-w-[62ch] pb-5 text-base leading-relaxed text-muted-foreground [&_a]:font-semibold [&_a]:text-foreground">
                <p>
                  {item.answer}
                  {item.link && (
                    <>
                      {" "}
                      {item.link.lead} <Link href={item.link.href}>{item.link.label}</Link>.
                    </>
                  )}
                </p>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
}
