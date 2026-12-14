import { BellRingIcon } from "lucide-react";
import Link from "next/link";

import { HeroThreads } from "./HeroThreads";
import { PhoneFrame } from "./PhoneFrame";
import { StoreButtons } from "./StoreButtons";

export function Hero() {
  return (
    <section
      aria-labelledby="hero-title"
      className="relative isolate overflow-hidden bg-primary text-primary-foreground"
    >
      <div className="absolute inset-0 -z-10">
        <HeroThreads />
      </div>

      <div className="mx-auto grid w-full max-w-6xl items-center gap-14 px-5 pt-14 pb-20 sm:px-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:pt-20 lg:pb-24">
        <div>
          <h1
            id="hero-title"
            className="max-w-[16ch] text-[clamp(2.4rem,6.2vw,4.6rem)] leading-[0.98] font-extrabold tracking-[-0.025em] text-balance"
          >
            Mira dónde viene tu bus antes de salir al paradero.
          </h1>
          <p className="mt-6 max-w-[52ch] text-lg leading-relaxed text-secondary sm:text-xl">
            VoyBus muestra en el mapa los buses de Antofagasta mientras recorren su línea. Desde el
            asiento pides la parada, y la app te avisa cuando tu paradero es el siguiente.
          </p>

          <StoreButtons tone="light" className="mt-9" />
          <Link
            href="#funciones"
            className="mt-5 inline-flex min-h-11 items-center rounded-lg font-semibold text-secondary underline decoration-signal decoration-2 underline-offset-[6px] hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-signal"
          >
            Ver cómo funciona
          </Link>
        </div>

        <div className="relative mx-auto w-full max-w-[19rem] lg:mr-0">
          <PhoneFrame
            src="/screenshots/mapa.webp"
            alt="Mapa de Antofagasta con el recorrido de la línea 101, sus paraderos y un bus en circulación; abajo, chips de líneas y botón Subir al bus."
            sizes="(min-width: 1024px) 304px, 72vw"
            className="outline-1 outline-[#4a5d66]"
            eager
          />
          <div
            role="img"
            aria-label="Aviso de la app: Tu parada es la próxima. Prepárate para bajar en Universidad de Antofagasta."
            className="absolute top-14 -left-6 right-6 flex gap-3 rounded-2xl bg-card p-4 text-card-foreground shadow-[0_18px_40px_-18px_rgb(0_0_0/0.55)] motion-safe:animate-arrive sm:-left-12"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-signal text-signal-foreground">
              <BellRingIcon className="size-5" aria-hidden="true" />
            </span>
            <span className="text-sm leading-snug">
              <span className="block font-bold">Tu parada es la próxima.</span>
              <span className="block text-muted-foreground">
                Prepárate para bajar en Universidad de Antofagasta.
              </span>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
