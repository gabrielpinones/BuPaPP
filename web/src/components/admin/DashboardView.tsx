"use client";

import { RotateCw, TriangleAlert } from "lucide-react";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useStats } from "@/hooks/admin/use-stats";
import { errorMessage } from "@/hooks/admin/use-stops";
import { KpiCards } from "./KpiCards";
import { PassengersLineChart } from "./charts/PassengersLineChart";
import { SectorDonutChart } from "./charts/SectorDonutChart";
import { TopStopsBarChart } from "./charts/TopStopsBarChart";

export function DashboardView() {
  const { data, error, isError, refetch, isFetching } = useStats();

  if (isError) {
    return (
      <Alert variant="destructive">
        <TriangleAlert aria-hidden="true" />
        <AlertTitle>No se pudieron cargar las estadísticas</AlertTitle>
        <AlertDescription>{errorMessage(error)}</AlertDescription>
        <AlertAction>
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RotateCw aria-hidden="true" />
            Reintentar
          </Button>
        </AlertAction>
      </Alert>
    );
  }

  return (
    <>
      <section aria-label="Indicadores">
        <KpiCards stats={data} />
      </section>
      <div className="grid gap-4 lg:grid-cols-5">
        <PassengersLineChart rows={data?.passengersByMonth} className="lg:col-span-3" />
        <SectorDonutChart stops={data?.stops} className="lg:col-span-2" />
      </div>
      <TopStopsBarChart rows={data?.topRequestedStops} />
    </>
  );
}
