import BlurText from "@/components/reactbits/BlurText";

import { StoreButtons } from "./StoreButtons";

export function FinalCta() {
  return (
    <section
      id="descargar"
      aria-labelledby="descargar-title"
      className="scroll-mt-16 bg-signal text-signal-foreground"
    >
      <div className="mx-auto grid w-full max-w-6xl items-end gap-10 px-5 py-16 sm:px-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:py-20">
        <div>
          <h2
            id="descargar-title"
            className="text-[clamp(2rem,4.8vw,3.5rem)] leading-[1.02] font-extrabold tracking-[-0.02em]"
          >
            <BlurText
              text="VoyBus llegará pronto a tu teléfono."
              animateBy="words"
              direction="bottom"
              delay={90}
              blur={8}
              distance={18}
            />
          </h2>
          <p className="mt-5 max-w-[46ch] text-lg leading-relaxed">
            Estamos preparando la publicación en Google Play y App Store. Mientras tanto, revisa{" "}
            <a href="#funciones" className="font-bold underline underline-offset-4 hover:decoration-2">
              qué hace la app
            </a>{" "}
            o resuelve tus dudas en las{" "}
            <a href="#preguntas" className="font-bold underline underline-offset-4 hover:decoration-2">
              preguntas frecuentes
            </a>
            .
          </p>
        </div>
        <StoreButtons tone="dark" magnetic />
      </div>
    </section>
  );
}
