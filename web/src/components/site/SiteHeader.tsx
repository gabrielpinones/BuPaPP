import Image from "next/image";
import Link from "next/link";

import { TextRoll } from "@/components/skiper/skiper58";

import { MobileNav } from "./MobileNav";
import { downloadHref, navLinks } from "./nav-links";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background">
      <a
        href="#contenido"
        className="sr-only z-50 rounded-lg bg-primary font-semibold text-primary-foreground focus:not-sr-only focus:absolute focus:px-4 focus:py-3 focus:top-3 focus:left-3 focus:outline-none focus:ring-3 focus:ring-signal"
      >
        Saltar al contenido
      </a>
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-6 px-5 sm:px-8">
        <Link
          href="/"
          aria-label="VoyBus, ir al inicio"
          className="-mx-2 flex min-h-11 items-center rounded-lg px-2 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Image
            src="/brand/voybus-logo.svg"
            alt=""
            width={132}
            height={46}
            className="h-9 w-auto"
            unoptimized
          />
        </Link>

        <nav aria-label="Principal" className="hidden md:block">
          <ul className="flex items-center gap-1">
            {navLinks.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="flex min-h-11 items-center rounded-lg px-3 text-[0.95rem] font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <TextRoll className="leading-tight">{link.label}</TextRoll>
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex items-center gap-2">
          <Link
            href={downloadHref}
            className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-[0.95rem] font-bold text-primary-foreground hover:bg-primary/85 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-signal"
          >
            Descargar
          </Link>
          <MobileNav />
        </div>
      </div>
    </header>
  );
}
