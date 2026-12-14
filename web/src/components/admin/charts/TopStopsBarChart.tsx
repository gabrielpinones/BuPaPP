"use client";

import { Bar, BarChart, CartesianGrid, LabelList, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { useIsMobile } from "@/hooks/use-mobile";
import { toTopStopsSeries } from "@/lib/admin/stats-series";
import type { StatsOverview } from "@/lib/api/schemas";
import { ChartCard } from "./ChartCard";

const config = {
  solicitudes: { label: "Solicitudes", color: "var(--chart-3)" },
} satisfies ChartConfig;

const ROW_HEIGHT = 34;
const MAX_LABEL = 28;

function shorten(label: string): string {
  return label.length > MAX_LABEL ? `${label.slice(0, MAX_LABEL - 1)}…` : label;
}

export function TopStopsBarChart({
  rows,
}: {
  rows: StatsOverview["topRequestedStops"] | undefined;
}) {
  const isMobile = useIsMobile();
  const data = rows ? toTopStopsSeries(rows) : [];
  const height = Math.max(160, data.length * ROW_HEIGHT + 40);

  return (
    <ChartCard
      title="Paraderos más solicitados"
      description="Solicitudes de parada registradas desde la app, por paradero."
      loading={!rows}
      empty={data.length === 0}
      emptyMessage="Aún no hay solicitudes de parada."
      summaryHeaders={["Paradero", "Solicitudes"]}
      summary={data.map((bar) => ({ label: bar.label, value: String(bar.solicitudes) }))}
    >
      <ChartContainer config={config} className="aspect-auto w-full" style={{ height }}>
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 40, bottom: 18, left: 4 }}
          accessibilityLayer={false}
        >
          <CartesianGrid horizontal={false} />
          <XAxis
            type="number"
            dataKey="solicitudes"
            allowDecimals={false}
            tickLine={false}
            tick={{ fill: "var(--muted-foreground)" }}
            axisLine={false}
            label={{
              value: "Solicitudes",
              position: "insideBottom",
              offset: -14,
              className: "fill-muted-foreground text-xs",
            }}
          />
          <YAxis
            type="category"
            dataKey={isMobile ? "code" : "label"}
            tickLine={false}
            tick={{ fill: "var(--foreground)" }}
            axisLine={false}
            width={isMobile ? 44 : 210}
            tickFormatter={shorten}
          />
          <ChartTooltip cursor={false} content={<ChartTooltipContent hideIndicator />} />
          <Bar
            dataKey="solicitudes"
            fill="var(--color-solicitudes)"
            radius={4}
            barSize={20}
            isAnimationActive={false}
          >
            <LabelList
              dataKey="solicitudes"
              position="right"
              offset={8}
              className="fill-foreground font-mono"
              fontSize={12}
            />
          </Bar>
        </BarChart>
      </ChartContainer>
    </ChartCard>
  );
}
