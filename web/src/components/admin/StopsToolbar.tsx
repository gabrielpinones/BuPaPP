"use client";

import { useEffect, useState } from "react";
import { Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { StopsViewState } from "@/lib/admin/stops-url";
import type { StatusFilter } from "@/lib/admin/stops-query";
import { SECTORS, type Sector } from "@/lib/api/schemas";
import { SECTOR_LABEL } from "@/lib/admin/stats-series";

const SEARCH_DEBOUNCE_MS = 250;
const ALL = "todos";

interface StopsToolbarProps {
  state: StopsViewState;
  onChange: (changes: Partial<StopsViewState>) => void;
  onCreate: () => void;
}

export function StopsToolbar({ state, onChange, onCreate }: StopsToolbarProps) {
  const [draft, setDraft] = useState(state.q);
  const [syncedQ, setSyncedQ] = useState(state.q);
  if (state.q !== syncedQ) {
    setSyncedQ(state.q);
    setDraft(state.q);
  }

  useEffect(() => {
    if (draft === state.q) return;
    const timer = window.setTimeout(() => onChange({ q: draft }), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [draft, state.q, onChange]);

  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-end">
      <div className="flex flex-1 flex-col gap-1.5">
        <Label htmlFor="stops-search">Buscar</Label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="stops-search"
            type="search"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Código, nombre, dirección o referencia"
            className="h-9 pl-8"
            autoComplete="off"
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 md:flex">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="stops-sector">Sector</Label>
          <Select
            value={state.sector ?? ALL}
            onValueChange={(value) =>
              onChange({ sector: value === ALL ? null : (value as Sector) })
            }
          >
            <SelectTrigger id="stops-sector" className="h-9! w-full md:w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Todos</SelectItem>
              {SECTORS.map((sector) => (
                <SelectItem key={sector} value={sector}>
                  {SECTOR_LABEL[sector]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="stops-status">Estado</Label>
          <Select
            value={state.status}
            onValueChange={(value) => onChange({ status: value as StatusFilter })}
          >
            <SelectTrigger id="stops-status" className="h-9! w-full md:w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos</SelectItem>
              <SelectItem value="activos">Activos</SelectItem>
              <SelectItem value="inactivos">Inactivos</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <Button onClick={onCreate} className="h-9 md:ml-2">
        <Plus aria-hidden="true" />
        Nuevo paradero
      </Button>
    </div>
  );
}
