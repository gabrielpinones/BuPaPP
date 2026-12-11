import { Badge } from "@/components/ui/badge";
import { SECTOR_COLOR, SECTOR_LABEL } from "@/lib/admin/stats-series";
import type { Sector } from "@/lib/api/schemas";
import { cn } from "@/lib/utils";

export function SectorBadge({ sector }: { sector: Sector }) {
  return (
    <Badge variant="outline" className="gap-1.5">
      <span
        className="size-2 rounded-full"
        style={{ backgroundColor: SECTOR_COLOR[sector] }}
        aria-hidden="true"
      />
      {SECTOR_LABEL[sector]}
    </Badge>
  );
}

export function StatusBadge({ active }: { active: boolean }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "gap-1.5",
        active
          ? "border-success/40 bg-success/10 text-success"
          : "border-border bg-muted text-muted-foreground",
      )}
    >
      <span
        className={cn("size-1.5 rounded-full", active ? "bg-success" : "bg-muted-foreground")}
        aria-hidden="true"
      />
      {active ? "Activo" : "Inactivo"}
    </Badge>
  );
}

const dateFormatter = new Intl.DateTimeFormat("es-CL", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "America/Santiago",
});

const dateTimeFormatter = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "America/Santiago",
});

export function formatDate(iso: string): string {
  return dateFormatter.format(new Date(iso));
}

export function formatDateTime(iso: string): string {
  return dateTimeFormatter.format(new Date(iso));
}
