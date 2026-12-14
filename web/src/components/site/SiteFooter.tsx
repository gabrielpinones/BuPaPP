import Image from "next/image";
import Link from "next/link";

import { site } from "@/config/site";

async function CurrentYear() {
  "use cache";
  return <>{new Date().getFullYear()}</>;
}

const linkClass =
  "inline-flex min-h-11 items-center rounded-md text-secondary underline-offset-4 hover:text-primary-foreground hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-signal";

export function SiteFooter() {
  return (
    <footer className="bg-primary text-primary-foreground">
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-5 pt-14 pb-8 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Image
            src="/brand/voybus-logo-oscuro.svg"
            alt="VoyBus"
            width={132}
            height={46}
            className="h-10 w-auto"
            unoptimized
          />
          <p className="mt-4 max-w-xs text-secondary">
            Los buses de Antofagasta en el mapa, en tiempo real.
          </p>
        </div>

        <nav aria-labelledby="footer-ayuda">
          <h2 id="footer-ayuda" className="text-sm font-bold text-signal">
            Ayuda
          </h2>
          <ul className="mt-2">
            <li>
              <Link href="/soporte" className={linkClass}>
                Soporte
              </Link>
            </li>
            <li>
              <a href={`mailto:${site.contactEmail}`} className={linkClass}>
                {site.contactEmail}
              </a>
            </li>
          </ul>
        </nav>

        <nav aria-labelledby="footer-legal">
          <h2 id="footer-legal" className="text-sm font-bold text-signal">
            Legal
          </h2>
          <ul className="mt-2">
            <li>
              <Link href="/privacidad" className={linkClass}>
                Política de privacidad
              </Link>
            </li>
            <li>
              <Link href="/terminos" className={linkClass}>
                Términos de uso
              </Link>
            </li>
            <li>
              <Link href="/eliminar-cuenta" className={linkClass}>
                Eliminar cuenta
              </Link>
            </li>
          </ul>
        </nav>
      </div>

      <div className="border-t border-sidebar-border">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-5 py-6 text-sm text-secondary sm:px-8 md:flex-row md:justify-between">
          <p>
            © <CurrentYear /> VoyBus. Proyecto del taller de Desarrollo de Soluciones Móviles,
            Universidad Católica del Norte, Antofagasta.
          </p>
          <p>
            Animaciones con{" "}
            <a href="https://reactbits.dev" className="underline underline-offset-4 hover:text-primary-foreground">
              React Bits
            </a>{" "}
            y{" "}
            <a href="https://skiper-ui.com" className="underline underline-offset-4 hover:text-primary-foreground">
              Skiper UI
            </a>
            .
          </p>
        </div>
      </div>
    </footer>
  );
}
