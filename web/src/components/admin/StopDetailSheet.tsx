"use client";

import type { ReactNode } from "react";
import { Pencil, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { AdminStop } from "@/lib/api/schemas";
import { SectorBadge, StatusBadge, formatDateTime } from "./StopBadges";
import { StopPhoto } from "./StopImagePreview";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 border-b py-3 last:border-b-0 sm:grid-cols-[9rem_1fr] sm:gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function Empty() {
  return <span className="text-muted-foreground">Sin registrar</span>;
}

interface StopDetailSheetProps {
  stop: AdminStop | null;
  onOpenChange: (open: boolean) => void;
  onEdit: (stop: AdminStop) => void;
}

export function StopDetailSheet({ stop, onOpenChange, onEdit }: StopDetailSheetProps) {
  return (
    <Sheet open={stop !== null} onOpenChange={onOpenChange}>
      <SheetContent showCloseButton={false} className="w-full overflow-y-auto sm:max-w-lg">
        {stop && (
          <>
            <SheetHeader className="pr-12">
              <SheetTitle className="text-lg">
                <span className="font-mono">{stop.code}</span> · {stop.name}
              </SheetTitle>
              <SheetDescription>Ficha del paradero, solo lectura.</SheetDescription>
            </SheetHeader>
            <SheetClose asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="absolute top-3 right-3"
                aria-label="Cerrar"
              >
                <X aria-hidden="true" />
              </Button>
            </SheetClose>
            <div className="px-4">
              {stop.imageUrl ? (
                <StopPhoto src={stop.imageUrl} alt={`Foto del paradero ${stop.name}`} />
              ) : null}
              <dl className="mt-2 text-sm">
                <Row label="ID">{stop.id}</Row>
                <Row label="Código">
                  <span className="font-mono">{stop.code}</span>
                </Row>
                <Row label="Nombre">{stop.name}</Row>
                <Row label="Estado">
                  <StatusBadge active={stop.isActive} />
                </Row>
                <Row label="Sector">
                  <SectorBadge sector={stop.sector} />
                </Row>
                <Row label="Coordenadas">
                  <span className="font-mono tabular-nums">
                    {stop.latitude}, {stop.longitude}
                  </span>
                </Row>
                <Row label="Dirección">{stop.address ?? <Empty />}</Row>
                <Row label="Referencia">{stop.landmark ?? <Empty />}</Row>
                <Row label="Descripción">{stop.description ?? <Empty />}</Row>
                <Row label="Equipamiento">
                  {stop.amenities.length > 0 ? (
                    <ul className="flex flex-wrap gap-1.5">
                      {stop.amenities.map((amenity) => (
                        <li key={amenity} className="rounded-md bg-muted px-2 py-0.5 text-xs">
                          {amenity}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <Empty />
                  )}
                </Row>
                <Row label="Accesibilidad">{stop.accessibility ?? <Empty />}</Row>
                <Row label="Fecha de registro">{formatDateTime(stop.createdAt)}</Row>
              </dl>
            </div>
            <SheetFooter>
              <Button onClick={() => onEdit(stop)}>
                <Pencil aria-hidden="true" />
                Editar
              </Button>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
