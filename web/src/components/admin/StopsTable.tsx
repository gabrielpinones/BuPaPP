"use client";

import { useMemo } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Eye,
  MapPinOff,
  MoreHorizontal,
  Pencil,
  Power,
  RotateCw,
  SearchX,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { filterStops, paginate, sortStops, type SortKey } from "@/lib/admin/stops-query";
import { hasActiveFilters, serializeViewState, type StopsViewState } from "@/lib/admin/stops-url";
import type { AdminStop } from "@/lib/api/schemas";
import { SectorBadge, StatusBadge, formatDate } from "./StopBadges";
import { StopsPagination } from "./StopsPagination";

export const PAGE_SIZE = 10;

export type StopAction = "detail" | "edit" | "toggle" | "delete";

interface StopsTableProps {
  stops: AdminStop[] | undefined;
  loading: boolean;
  error: string | null;
  state: StopsViewState;
  onChange: (changes: Partial<StopsViewState>) => void;
  onRetry: () => void;
  onAction: (action: StopAction, stop: AdminStop) => void;
  pathname?: string;
}

const COLUMNS: { key: SortKey | null; label: string; className?: string }[] = [
  { key: "code", label: "Código", className: "w-24" },
  { key: "name", label: "Nombre" },
  { key: "sector", label: "Sector", className: "w-28" },
  { key: null, label: "Estado", className: "w-28" },
  { key: "createdAt", label: "Fecha de alta", className: "w-32" },
];

function SortIcon({ active, dir }: { active: boolean; dir: "asc" | "desc" }) {
  if (!active) return <ArrowUpDown className="size-3.5 opacity-60" aria-hidden="true" />;
  return dir === "asc" ? (
    <ArrowUp className="size-3.5" aria-hidden="true" />
  ) : (
    <ArrowDown className="size-3.5" aria-hidden="true" />
  );
}

export function StopsTable({
  stops,
  loading,
  error,
  state,
  onChange,
  onRetry,
  onAction,
  pathname = "/admin/paraderos",
}: StopsTableProps) {
  const result = useMemo(() => {
    const filtered = filterStops(stops ?? [], {
      search: state.q,
      sector: state.sector,
      status: state.status,
    });
    return paginate(
      sortStops(filtered, { key: state.sort, dir: state.dir }),
      state.page,
      PAGE_SIZE,
    );
  }, [stops, state]);

  if (error) {
    return (
      <Alert variant="destructive">
        <TriangleAlert aria-hidden="true" />
        <AlertTitle>No se pudieron cargar los paraderos</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
        <AlertAction>
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RotateCw aria-hidden="true" />
            Reintentar
          </Button>
        </AlertAction>
      </Alert>
    );
  }

  const toggleSort = (key: SortKey) =>
    onChange({ sort: key, dir: state.sort === key && state.dir === "asc" ? "desc" : "asc" });
  const hrefFor = (page: number) => {
    const query = serializeViewState({ ...state, page });
    return query ? `${pathname}?${query}` : pathname;
  };
  const first = result.total === 0 ? 0 : (result.page - 1) * PAGE_SIZE + 1;
  const last = Math.min(result.page * PAGE_SIZE, result.total);
  const filtersOn = hasActiveFilters(state);

  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-hidden rounded-xl border bg-card">
        <Table className="min-w-[760px]" aria-busy={loading} aria-label="Paraderos">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {COLUMNS.map((column) => {
                const active = column.key !== null && state.sort === column.key;
                return (
                  <TableHead
                    key={column.label}
                    className={column.className}
                    aria-sort={
                      column.key === null
                        ? undefined
                        : active
                          ? state.dir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                    }
                  >
                    {column.key === null ? (
                      column.label
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="-ml-2 font-medium"
                        onClick={() => toggleSort(column.key as SortKey)}
                      >
                        {column.label}
                        <SortIcon active={active} dir={state.dir} />
                      </Button>
                    )}
                  </TableHead>
                );
              })}
              <TableHead className="w-16 text-right">
                <span className="sr-only">Acciones</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading
              ? Array.from({ length: 6 }, (_, index) => (
                  <TableRow key={index}>
                    {Array.from({ length: 6 }, (__, cell) => (
                      <TableCell key={cell}>
                        <Skeleton className="h-5 w-full" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              : result.items.map((stop) => (
                  <TableRow key={stop.id} data-stop-code={stop.code}>
                    <TableCell className="font-mono font-medium">{stop.code}</TableCell>
                    <TableCell className="max-w-72 whitespace-normal">
                      <span className="block font-medium">{stop.name}</span>
                      {stop.address && (
                        <span className="block text-xs text-muted-foreground">{stop.address}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <SectorBadge sector={stop.sector} />
                    </TableCell>
                    <TableCell>
                      <StatusBadge active={stop.isActive} />
                    </TableCell>
                    <TableCell className="text-muted-foreground tabular-nums">
                      {formatDate(stop.createdAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu modal={false}>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Acciones para ${stop.code}`}
                          >
                            <MoreHorizontal aria-hidden="true" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                          <DropdownMenuItem onSelect={() => onAction("detail", stop)}>
                            <Eye aria-hidden="true" />
                            Ver detalle
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => onAction("edit", stop)}>
                            <Pencil aria-hidden="true" />
                            Editar
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => onAction("toggle", stop)}>
                            <Power aria-hidden="true" />
                            {stop.isActive ? "Desactivar" : "Activar"}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() => onAction("delete", stop)}
                          >
                            <Trash2 aria-hidden="true" />
                            Eliminar
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
          </TableBody>
        </Table>
        {!loading && result.total === 0 && (
          <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
            {filtersOn ? (
              <SearchX className="size-8 text-muted-foreground" aria-hidden="true" />
            ) : (
              <MapPinOff className="size-8 text-muted-foreground" aria-hidden="true" />
            )}
            <p className="text-sm text-muted-foreground">
              {filtersOn
                ? "Ningún paradero coincide con la búsqueda y los filtros."
                : "Todavía no hay paraderos en el catálogo."}
            </p>
            {filtersOn && (
              <Button
                variant="outline"
                onClick={() => onChange({ q: "", sector: null, status: "todos" })}
              >
                Limpiar filtros
              </Button>
            )}
          </div>
        )}
      </div>
      {!loading && result.total > 0 && (
        <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
          <p className="text-sm text-muted-foreground" aria-live="polite">
            Mostrando {first}–{last} de {result.total}
          </p>
          <StopsPagination
            page={result.page}
            pageCount={result.pageCount}
            hrefFor={hrefFor}
            onPageChange={(page) => onChange({ page })}
          />
        </div>
      )}
    </div>
  );
}
