import { FeatureRoute } from "./FeatureRoute";
import { StopRequestCard } from "./StopRequestCard";

export function Features() {
  return (
    <section id="funciones" aria-labelledby="funciones-title" className="scroll-mt-16 py-20 lg:py-28">
      <div className="mx-auto grid w-full max-w-6xl gap-12 px-5 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <h2
            id="funciones-title"
            className="text-[clamp(2rem,4.4vw,3.25rem)] leading-[1.02] font-extrabold tracking-[-0.02em] text-balance"
          >
            Del paradero a tu bajada
          </h2>
          <p className="mt-5 max-w-[42ch] text-lg leading-relaxed text-muted-foreground">
            VoyBus tiene vistas para pasajeros, conductores y la administración del servicio. Esto es
            lo que usas tú como pasajero.
          </p>
        </div>
        <FeatureRoute />
      </div>

      <div className="mx-auto mt-20 w-full max-w-6xl px-5 sm:px-8 lg:mt-28">
        <StopRequestCard />
      </div>
    </section>
  );
}
