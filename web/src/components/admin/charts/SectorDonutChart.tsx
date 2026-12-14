"use client";

import { Cell, Label, Pie, PieChart } from "recharts";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { SECTOR_COLOR, SECTOR_LABEL, toSectorSeries } from "@/lib/admin/stats-series";
import type { StatsOverview } from "@/lib/api/schemas";
import { ChartCard } from "./ChartCard";

const config = {
  paraderos: { label: "Paraderos" },
  NORTE: { label: SECTOR_LABEL.NORTE, color: SECTOR_COLOR.NORTE },
  CENTRO: { label: SECTOR_LABEL.CENTRO, color: SECTOR_COLOR.CENTRO },
  SUR: { label: SECTOR_LABEL.SUR, color: SECTOR_COLOR.SUR },
} satisfies ChartConfig;

interface SectorDonutChartProps {
  stops: StatsOverview["stops"] | undefined;
  className?: string;
}

export function SectorDonutChart({ stops, className }: SectorDonutChartProps) {
  const data = stops ? toSectorSeries(stops.bySector) : [];
  const total = data.reduce((sum, slice) => sum + slice.paraderos, 0);

  return (
    <ChartCard
      className={className}
      title="Paraderos por sector"
      description="Catálogo completo, activos e inactivos, por sector de la ciudad."
      loading={!stops}
      empty={total === 0}
      emptyMessage="Todavía no hay paraderos en el catálogo."
      summaryHeaders={["Sector", "Paraderos"]}
      summary={[
        ...data.map((slice) => ({ label: slice.label, value: String(slice.paraderos) })),
        { label: "Total", value: String(total) },
      ]}
    >
      <ChartContainer config={config} className="mx-auto aspect-auto h-64 w-full max-w-sm">
        <PieChart accessibilityLayer={false}>
          <ChartTooltip content={<ChartTooltipContent nameKey="sector" hideLabel />} />
          <Pie
            data={data}
            dataKey="paraderos"
            nameKey="sector"
            innerRadius="58%"
            outerRadius="85%"
            paddingAngle={2}
            strokeWidth={2}
            stroke="var(--card)"
            isAnimationActive={false}
          >
            {data.map((slice) => (
              <Cell key={slice.sector} fill={slice.fill} />
            ))}
            <Label
              content={({ viewBox }) => {
                if (!viewBox || !("cx" in viewBox)) return null;
                const { cx, cy } = viewBox;
                return (
                  <text x={cx} y={cy} textAnchor="middle" dominantBaseline="middle">
                    <tspan
                      x={cx}
                      y={cy}
                      className="fill-foreground font-mono text-3xl font-semibold"
                    >
                      {total}
                    </tspan>
                    <tspan x={cx} y={(cy ?? 0) + 22} className="fill-muted-foreground text-xs">
                      paraderos
                    </tspan>
                  </text>
                );
              }}
            />
          </Pie>
          <ChartLegend itemSorter={null} content={<ChartLegendContent nameKey="sector" />} />
        </PieChart>
      </ChartContainer>
    </ChartCard>
  );
}
