"use client";

import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { toPassengersSeries } from "@/lib/admin/stats-series";
import type { StatsOverview } from "@/lib/api/schemas";
import { ChartCard } from "./ChartCard";

const config = {
  pasajeros: { label: "Nuevos pasajeros", color: "var(--chart-2)" },
} satisfies ChartConfig;

interface PassengersLineChartProps {
  rows: StatsOverview["passengersByMonth"] | undefined;
  className?: string;
}

export function PassengersLineChart({ rows, className }: PassengersLineChartProps) {
  const data = rows ? toPassengersSeries(rows) : [];
  const empty = data.every((point) => point.pasajeros === 0);

  return (
    <ChartCard
      className={className}
      title="Nuevos pasajeros por mes"
      description="Cuentas de pasajero creadas en los últimos 12 meses."
      loading={!rows}
      empty={empty}
      emptyMessage="No hay registros de pasajeros en los últimos 12 meses."
      summaryHeaders={["Mes", "Nuevos pasajeros"]}
      summary={data.map((point) => ({ label: point.label, value: String(point.pasajeros) }))}
    >
      <ChartContainer config={config} className="aspect-auto h-64 w-full">
        <LineChart
          data={data}
          margin={{ top: 8, right: 12, bottom: 18, left: 0 }}
          accessibilityLayer={false}
        >
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="label"
            tickLine={false}
            tick={{ fill: "var(--muted-foreground)" }}
            axisLine={false}
            tickMargin={8}
            minTickGap={16}
            label={{
              value: "Mes de registro",
              position: "insideBottom",
              offset: -14,
              className: "fill-muted-foreground text-xs",
            }}
          />
          <YAxis
            allowDecimals={false}
            tickLine={false}
            tick={{ fill: "var(--muted-foreground)" }}
            axisLine={false}
            width={52}
            label={{
              value: "Pasajeros",
              angle: -90,
              position: "insideLeft",
              offset: 4,
              className: "fill-muted-foreground text-xs",
            }}
          />
          <ChartTooltip content={<ChartTooltipContent />} />
          <ChartLegend
            verticalAlign="top"
            align="right"
            content={<ChartLegendContent verticalAlign="top" />}
          />
          <Line
            dataKey="pasajeros"
            type="monotone"
            stroke="var(--color-pasajeros)"
            strokeWidth={2.5}
            dot={{ r: 3, fill: "var(--color-pasajeros)" }}
            activeDot={{ r: 5 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ChartContainer>
    </ChartCard>
  );
}
