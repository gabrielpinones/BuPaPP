import type { LucideIcon } from "lucide-react";
import { BellRing, CircleOff, MapPin, Route, Users } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { StatsOverview } from "@/lib/api/schemas";
import { cn } from "@/lib/utils";

const number = new Intl.NumberFormat("es-CL");

interface Kpi {
  id: string;
  label: string;
  value: number;
  context: string;
  icon: LucideIcon;
  tone: string;
}

function percentOf(part: number, total: number): string {
  return total === 0 ? "0 %" : `${Math.round((part / total) * 100)} %`;
}

function kpisOf(stats: StatsOverview): Kpi[] {
  return [
    {
      id: "activos",
      label: "Paraderos activos",
      value: stats.stops.active,
      context: `de ${number.format(stats.stops.total)} en el catálogo`,
      icon: MapPin,
      tone: "text-route",
    },
    {
      id: "inactivos",
      label: "Paraderos inactivos",
      value: stats.stops.inactive,
      context: `${percentOf(stats.stops.inactive, stats.stops.total)} del catálogo`,
      icon: CircleOff,
      tone: "text-warning",
    },
    {
      id: "pasajeros",
      label: "Pasajeros registrados",
      value: stats.passengers.total,
      context: `+${number.format(stats.passengers.newThisMonth)} este mes`,
      icon: Users,
      tone: "text-success",
    },
    {
      id: "solicitudes",
      label: "Solicitudes de parada este mes",
      value: stats.stopRequests.thisMonth,
      context: `de ${number.format(stats.stopRequests.total)} en total`,
      icon: BellRing,
      tone: "text-signal",
    },
    {
      id: "lineas",
      label: "Líneas activas",
      value: stats.linesActive,
      context: "en operación",
      icon: Route,
      tone: "text-chart-4",
    },
  ];
}

export function KpiCards({ stats }: { stats: StatsOverview | undefined }) {
  if (!stats) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-5" aria-busy="true">
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} className="h-[7.5rem] rounded-xl" />
        ))}
      </div>
    );
  }

  return (
    <dl className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-5 [&>*:last-child]:col-span-2 xl:[&>*:last-child]:col-span-1">
      {kpisOf(stats).map((kpi) => (
        <Card key={kpi.id} className="relative gap-3 px-4" data-kpi={kpi.id}>
          <kpi.icon className={cn("absolute top-4 right-4 size-5", kpi.tone)} aria-hidden="true" />
          <dt className="pr-8 text-sm leading-snug text-muted-foreground">{kpi.label}</dt>
          <dd className="flex flex-col gap-1">
            <span className="font-mono text-3xl font-semibold tabular-nums tracking-tight">
              {number.format(kpi.value)}
            </span>
            <span className="text-xs text-muted-foreground">{kpi.context}</span>
          </dd>
        </Card>
      ))}
    </dl>
  );
}
