"use client";

import { useState, type ReactNode } from "react";

import Magnet from "@/components/reactbits/Magnet";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { site } from "@/config/site";
import { cn } from "@/lib/utils";

type Store = "google" | "apple";

// Glifos propios, sin los logos oficiales: un triángulo de reproducción y un teléfono.
function PlayGlyph() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-7 shrink-0" fill="none">
      <path
        d="M6 3.8v16.4a.8.8 0 0 0 1.2.7l13.6-8.2a.8.8 0 0 0 0-1.4L7.2 3.1A.8.8 0 0 0 6 3.8Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M6.4 3.6 15 12l-8.6 8.4" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

function PhoneGlyph() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-7 shrink-0" fill="none">
      <rect x="6" y="2.5" width="12" height="19" rx="2.6" stroke="currentColor" strokeWidth="1.8" />
      <path d="M10.5 5.5h3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M9.5 13.5 12 16l2.5-2.5M12 9v7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const STORES: Record<Store, { name: string; glyph: ReactNode }> = {
  google: { name: "Google Play", glyph: <PlayGlyph /> },
  apple: { name: "App Store", glyph: <PhoneGlyph /> },
};

type StoreButtonsProps = {
  tone?: "light" | "dark";
  magnetic?: boolean;
  className?: string;
};

export function StoreButtons({ tone = "dark", magnetic = false, className }: StoreButtonsProps) {
  const [open, setOpen] = useState(false);
  const [store, setStore] = useState<Store>("google");

  const badge = cn(
    "inline-flex min-h-14 min-w-[13.5rem] items-center gap-3 rounded-xl px-4 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-3",
    tone === "dark"
      ? "bg-primary text-primary-foreground hover:bg-[#33454e] focus-visible:ring-ring/60"
      : "bg-background text-foreground hover:bg-secondary focus-visible:ring-signal",
  );

  const renderButton = (key: Store) => {
    const button = (
      <button
        type="button"
        className={badge}
        onClick={() => {
          setStore(key);
          setOpen(true);
        }}
      >
        {STORES[key].glyph}
        <span className="flex flex-col leading-tight">
          <span className="text-xs font-medium opacity-85">Próximamente en</span>
          <span className="text-lg font-bold">{STORES[key].name}</span>
        </span>
      </button>
    );
    return magnetic ? (
      <Magnet key={key} padding={40} magnetStrength={4} maxOffset={10}>
        {button}
      </Magnet>
    ) : (
      <span key={key}>{button}</span>
    );
  };

  return (
    <>
      <div className={cn("flex flex-wrap gap-3", className)}>
        {renderButton("google")}
        {renderButton("apple")}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent showCloseButton={false} className="gap-5 p-6 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold">
              VoyBus llegará pronto a {STORES[store].name}
            </DialogTitle>
            <DialogDescription className="text-base text-muted-foreground">
              Todavía no publicamos la app en {STORES[store].name}. Cuando esté disponible, este botón
              te llevará a la ficha de la tienda. Si tienes dudas, escríbenos a {site.contactEmail}.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button className="h-11 px-5 text-base font-bold">Entendido</Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
