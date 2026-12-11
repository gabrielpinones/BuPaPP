"use client";

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { PhoneFrame } from "./PhoneFrame";

const shots = [
  {
    src: "/screenshots/mapa.webp",
    alt: "Mapa de Antofagasta con el recorrido de la línea 101, sus paraderos y un bus en circulación; abajo, chips de líneas y botón Subir al bus.",
    caption: "El mapa con el recorrido de una línea, sus paraderos y el bus en circulación.",
  },
  {
    src: "/screenshots/parada.webp",
    alt: "Viaje en el bus V01 de la línea 101 con el aviso Solicitud enviada para Catedral de Antofagasta y la lista de paraderos pendientes.",
    caption: "Ya arriba del bus: la solicitud de parada enviada y los paraderos que quedan.",
  },
  {
    src: "/screenshots/avisos.webp",
    alt: "Pantalla de avisos con tres incidencias de la línea 101 (grave, leve y moderada) sin leer.",
    caption: "Los avisos de incidencias en las líneas, con su gravedad.",
  },
  {
    src: "/screenshots/qr.webp",
    alt: "Pantalla Subir al bus con el código VB-002 ingresado y la ficha del bus V02 de la línea 102 hacia Mall Plaza.",
    caption: "Subir al bus: escaneas el QR o escribes el código del bus.",
  },
];

export function Screenshots() {
  const trackRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });

  const measure = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const max = track.scrollWidth - track.clientWidth;
    setEdges({ start: track.scrollLeft <= 4, end: track.scrollLeft >= max - 4 });
  }, []);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return undefined;
    measure();
    track.addEventListener("scroll", measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    return () => {
      track.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, [measure]);

  const step = (direction: 1 | -1) => {
    const track = trackRef.current;
    const item = track?.querySelector("li");
    if (!track || !item) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    track.scrollBy({ left: direction * (item.clientWidth + 24), behavior: reduce ? "auto" : "smooth" });
  };

  const scrollable = !(edges.start && edges.end);
  const arrow =
    "inline-flex size-11 items-center justify-center rounded-full border-2 border-primary text-primary hover:bg-primary hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:border-input disabled:text-input disabled:hover:bg-transparent";

  return (
    <section id="capturas" aria-labelledby="capturas-title" className="scroll-mt-16 bg-secondary py-20 lg:py-28">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-end justify-between gap-6 px-5 sm:px-8">
        <div>
          <h2
            id="capturas-title"
            className="text-[clamp(2rem,4.4vw,3.25rem)] leading-[1.02] font-extrabold tracking-[-0.02em]"
          >
            Así se ve en el teléfono
          </h2>
          <p className="mt-4 max-w-[50ch] text-lg text-muted-foreground">
            Capturas de la app con los datos de prueba del proyecto.
          </p>
        </div>
        {scrollable && (
          <div className="flex gap-3">
            <button type="button" aria-label="Captura anterior" className={arrow} disabled={edges.start} onClick={() => step(-1)}>
              <ChevronLeftIcon className="size-5" aria-hidden="true" />
            </button>
            <button type="button" aria-label="Captura siguiente" className={arrow} disabled={edges.end} onClick={() => step(1)}>
              <ChevronRightIcon className="size-5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      <div className="mx-auto mt-12 w-full max-w-6xl">
        <div
          ref={trackRef}
          tabIndex={0}
          role="region"
          aria-label="Capturas de VoyBus. Usa las flechas del teclado para desplazarte."
          className="snap-x snap-mandatory scroll-px-5 overflow-x-auto px-5 pb-6 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:scroll-px-8 sm:px-8"
        >
          <ul className="flex w-max gap-6">
            {shots.map((shot) => (
              <li key={shot.src} className="w-[15rem] shrink-0 snap-start sm:w-[15.5rem]">
                <figure>
                  <PhoneFrame src={shot.src} alt={shot.alt} sizes="248px" />
                  <figcaption className="mt-4 text-base leading-snug">{shot.caption}</figcaption>
                </figure>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
