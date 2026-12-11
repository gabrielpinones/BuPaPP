import type { AdminStop, Sector } from "@/lib/api/schemas";

export type StatusFilter = "todos" | "activos" | "inactivos";
export type SortKey = "code" | "name" | "sector" | "createdAt";
export type SortDir = "asc" | "desc";

export interface StopsFilter {
  search: string;
  sector: Sector | null;
  status: StatusFilter;
}

export interface StopsSort {
  key: SortKey;
  dir: SortDir;
}

export interface Page<T> {
  items: T[];
  page: number;
  pageCount: number;
  total: number;
}

export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

export function filterStops(stops: readonly AdminStop[], filter: StopsFilter): AdminStop[] {
  const needle = normalizeText(filter.search);
  return stops.filter((stop) => {
    if (filter.sector && stop.sector !== filter.sector) return false;
    if (filter.status === "activos" && !stop.isActive) return false;
    if (filter.status === "inactivos" && stop.isActive) return false;
    if (!needle) return true;
    return [stop.code, stop.name, stop.address, stop.landmark].some(
      (field) => field != null && normalizeText(field).includes(needle),
    );
  });
}

const SECTOR_ORDER: Record<Sector, number> = { NORTE: 0, CENTRO: 1, SUR: 2 };
const collator = new Intl.Collator("es-CL", { numeric: true, sensitivity: "base" });

function compare(a: AdminStop, b: AdminStop, key: SortKey): number {
  switch (key) {
    case "code":
      return collator.compare(a.code, b.code);
    case "name":
      return collator.compare(a.name, b.name);
    case "sector":
      return SECTOR_ORDER[a.sector] - SECTOR_ORDER[b.sector];
    case "createdAt":
      return Date.parse(a.createdAt) - Date.parse(b.createdAt);
  }
}

export function sortStops(stops: readonly AdminStop[], sort: StopsSort): AdminStop[] {
  const sign = sort.dir === "asc" ? 1 : -1;
  return [...stops].sort(
    (a, b) => sign * compare(a, b, sort.key) || collator.compare(a.code, b.code),
  );
}

export function paginate<T>(items: readonly T[], page: number, pageSize: number): Page<T> {
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Number.isFinite(page) ? Math.min(Math.max(1, Math.trunc(page)), pageCount) : 1;
  const start = (safePage - 1) * pageSize;
  return { items: items.slice(start, start + pageSize), page: safePage, pageCount, total };
}
