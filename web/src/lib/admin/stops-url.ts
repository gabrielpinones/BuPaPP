import type { Sector } from "@/lib/api/schemas";
import type { SortDir, SortKey, StatusFilter } from "./stops-query";

export interface StopsViewState {
  q: string;
  sector: Sector | null;
  status: StatusFilter;
  page: number;
  sort: SortKey;
  dir: SortDir;
}

export const DEFAULT_VIEW_STATE: StopsViewState = {
  q: "",
  sector: null,
  status: "todos",
  page: 1,
  sort: "code",
  dir: "asc",
};

const SECTOR_PARAM: Record<string, Sector> = { norte: "NORTE", centro: "CENTRO", sur: "SUR" };
const SORT_PARAM: Record<string, SortKey> = {
  codigo: "code",
  nombre: "name",
  sector: "sector",
  alta: "createdAt",
};
const SORT_TO_PARAM: Record<SortKey, string> = {
  code: "codigo",
  name: "nombre",
  sector: "sector",
  createdAt: "alta",
};

interface ReadableParams {
  get(name: string): string | null;
}

export function parseViewState(params: ReadableParams): StopsViewState {
  const estado = params.get("estado");
  const page = Number.parseInt(params.get("pagina") ?? "", 10);
  const dir = params.get("dir");
  return {
    q: params.get("q")?.slice(0, 100) ?? "",
    sector: SECTOR_PARAM[params.get("sector") ?? ""] ?? null,
    status: estado === "activos" || estado === "inactivos" ? estado : "todos",
    page: Number.isFinite(page) && page > 0 ? page : 1,
    sort: SORT_PARAM[params.get("orden") ?? ""] ?? DEFAULT_VIEW_STATE.sort,
    dir: dir === "desc" ? "desc" : "asc",
  };
}

export function serializeViewState(state: StopsViewState): string {
  const params = new URLSearchParams();
  if (state.q.trim()) params.set("q", state.q.trim());
  if (state.sector) params.set("sector", state.sector.toLowerCase());
  if (state.status !== "todos") params.set("estado", state.status);
  if (state.sort !== DEFAULT_VIEW_STATE.sort || state.dir !== DEFAULT_VIEW_STATE.dir) {
    params.set("orden", SORT_TO_PARAM[state.sort]);
    params.set("dir", state.dir);
  }
  if (state.page > 1) params.set("pagina", String(state.page));
  return params.toString();
}

export function hasActiveFilters(state: StopsViewState): boolean {
  return state.q.trim() !== "" || state.sector !== null || state.status !== "todos";
}
