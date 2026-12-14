import type { Sector, StatsOverview } from "@/lib/api/schemas";

export const SECTOR_LABEL: Record<Sector, string> = {
  NORTE: "Norte",
  CENTRO: "Centro",
  SUR: "Sur",
};

export const SECTOR_COLOR: Record<Sector, string> = {
  NORTE: "var(--chart-2)",
  CENTRO: "var(--chart-3)",
  SUR: "var(--chart-4)",
};

const monthFormatter = new Intl.DateTimeFormat("es-CL", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function monthLabel(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return month;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  const parts = monthFormatter.formatToParts(date);
  const name = parts.find((part) => part.type === "month")?.value.replace(".", "") ?? "";
  const year = parts.find((part) => part.type === "year")?.value ?? match[1];
  return `${name} ${year}`;
}

export interface PassengersPoint {
  month: string;
  label: string;
  pasajeros: number;
}

export function toPassengersSeries(rows: StatsOverview["passengersByMonth"]): PassengersPoint[] {
  return rows.map((row) => ({
    month: row.month,
    label: monthLabel(row.month),
    pasajeros: row.count,
  }));
}

export interface SectorSlice {
  sector: Sector;
  label: string;
  paraderos: number;
  fill: string;
}

export function toSectorSeries(bySector: StatsOverview["stops"]["bySector"]): SectorSlice[] {
  return (Object.keys(SECTOR_LABEL) as Sector[]).map((sector) => ({
    sector,
    label: SECTOR_LABEL[sector],
    paraderos: bySector[sector],
    fill: SECTOR_COLOR[sector],
  }));
}

export interface TopStopBar {
  stopId: number;
  label: string;
  code: string;
  name: string;
  solicitudes: number;
}

export function toTopStopsSeries(rows: StatsOverview["topRequestedStops"]): TopStopBar[] {
  return rows.map((row) => ({
    stopId: row.stopId,
    label: `${row.code} · ${row.name}`,
    code: row.code,
    name: row.name,
    solicitudes: row.count,
  }));
}
