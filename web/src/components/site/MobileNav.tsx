"use client";

import { MenuIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

import { downloadHref, navLinks } from "./nav-links";

export function MobileNav() {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        aria-label="Abrir menú"
        className="inline-flex size-11 items-center justify-center rounded-lg text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:hidden"
      >
        <MenuIcon className="size-6" aria-hidden="true" />
      </SheetTrigger>
      <SheetContent side="right" showCloseButton={false} className="w-[min(20rem,85vw)] gap-0 p-0">
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <SheetTitle className="text-base font-bold">Menú</SheetTitle>
          <SheetClose
            aria-label="Cerrar menú"
            className="inline-flex size-11 items-center justify-center rounded-lg hover:bg-secondary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <XIcon className="size-5" aria-hidden="true" />
          </SheetClose>
        </div>
        <SheetDescription className="sr-only">Secciones del sitio de VoyBus</SheetDescription>
        <nav aria-label="Menú principal" className="px-3 py-4">
          <ul className="flex flex-col">
            {navLinks.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className="flex min-h-12 items-center rounded-lg px-3 text-lg font-semibold hover:bg-secondary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
          <Link
            href={downloadHref}
            onClick={() => setOpen(false)}
            className="mt-4 flex min-h-12 items-center justify-center rounded-lg bg-primary px-4 text-lg font-bold text-primary-foreground hover:bg-primary/85 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-signal"
          >
            Descargar
          </Link>
        </nav>
      </SheetContent>
    </Sheet>
  );
}
