"use client";

import { BellRingIcon, CheckIcon } from "lucide-react";
import type { CSSProperties } from "react";

import SpotlightCard from "@/components/reactbits/SpotlightCard";

const steps = [
  {
    title: "Elige dónde bajas",
    body: "La lista muestra solo los paraderos que el bus todavía no pasa.",
  },
  {
    title: "Toca «Solicitar parada»",
    body: "El conductor recibe la solicitud. Si el bus ya está a menos de 150 metros del paradero, la app te pide usar el timbre.",
  },
];

export function StopRequestCard() {
  return (
    <SpotlightCard
      theme="dark"
      spotlightColor="#F2B33D"
      intensity={0.12}
      borderGlow={0.5}
      spotlightSize={320}
      className="text-primary-foreground max-sm:p-6 sm:p-10 lg:p-12"
      style={
        {
          "--spotlight-card-surface": "#26343B",
          "--spotlight-card-shadow": "none",
        } as CSSProperties
      }
    >
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:gap-14">
        <div>
          <h3 className="text-[clamp(1.6rem,3.4vw,2.25rem)] leading-tight font-extrabold tracking-[-0.015em]">
            Pedir la parada toma dos pasos
          </h3>
          <p className="mt-3 max-w-[48ch] text-secondary">
            Primero te vinculas al bus con su QR. Después:
          </p>
          <ol className="mt-8 flex flex-col gap-7">
            {steps.map((step, i) => (
              <li key={step.title} className="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-4">
                <span
                  aria-hidden="true"
                  className="flex size-11 items-center justify-center rounded-lg bg-signal font-mono text-lg font-bold text-signal-foreground"
                >
                  {i + 1}
                </span>
                <div>
                  <p className="text-lg font-bold">
                    <span className="sr-only">Paso {i + 1}: </span>
                    {step.title}
                  </p>
                  <p className="mt-1 text-secondary">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <figure className="flex flex-col justify-center gap-3">
          <div className="flex gap-3 rounded-xl border-l-4 border-success bg-card p-4 text-card-foreground">
            <CheckIcon className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
            <p className="text-sm leading-snug">
              <span className="block font-bold">Solicitud enviada para Hospital Regional.</span>
              <span className="text-muted-foreground">Te avisaremos antes de llegar.</span>
            </p>
          </div>
          <div className="flex gap-3 rounded-xl border-l-4 border-signal bg-card p-4 text-card-foreground">
            <BellRingIcon className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden="true" />
            <p className="text-sm leading-snug">
              <span className="block font-bold">Tu parada es la próxima.</span>
              <span className="text-muted-foreground">Prepárate para bajar en Hospital Regional.</span>
            </p>
          </div>
          <figcaption className="text-sm text-secondary">
            Los dos avisos que ves en la app: al enviar la solicitud y cuando el bus va a tu paradero.
          </figcaption>
        </figure>
      </div>
    </SpotlightCard>
  );
}
