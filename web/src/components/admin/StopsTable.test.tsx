import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { makeStop } from "@/lib/admin/fixtures";
import { DEFAULT_VIEW_STATE, type StopsViewState } from "@/lib/admin/stops-url";
import type { AdminStop } from "@/lib/api/schemas";
import { StopsTable } from "./StopsTable";

afterEach(cleanup);

const stops: AdminStop[] = Array.from({ length: 23 }, (_, index) =>
  makeStop({
    id: index + 1,
    name: index === 4 ? "Terminal Pesquero" : `Paradero ${index + 1}`,
    address: index === 4 ? "Av. Grecia 1200" : null,
    isActive: index % 5 !== 0,
  }),
);

function Harness({
  initial = {},
  onAction = vi.fn(),
}: {
  initial?: Partial<StopsViewState>;
  onAction?: () => void;
}) {
  const [state, setState] = useState<StopsViewState>({ ...DEFAULT_VIEW_STATE, ...initial });
  return (
    <StopsTable
      stops={stops}
      loading={false}
      error={null}
      state={state}
      onChange={(changes) => setState((current) => ({ ...current, ...changes }))}
      onRetry={vi.fn()}
      onAction={onAction}
    />
  );
}

function bodyRows() {
  const [, body] = screen.getAllByRole("rowgroup");
  return within(body!).getAllByRole("row");
}

describe("StopsTable", () => {
  it("renderiza 10 filas por página con su resumen", () => {
    render(<Harness />);
    expect(bodyRows()).toHaveLength(10);
    expect(screen.getByText("Mostrando 1–10 de 23")).toBeInTheDocument();
    const first = bodyRows()[0]!;
    expect(within(first).getByText("P01")).toBeInTheDocument();
    expect(within(first).getByText("Inactivo")).toBeInTheDocument();
  });

  it("pagina con los enlaces de la paginación", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("link", { name: "Página siguiente" }));
    expect(screen.getByText("Mostrando 11–20 de 23")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Página 3" }));
    expect(bodyRows()).toHaveLength(3);
    expect(screen.getByRole("link", { name: "Página 3" })).toHaveAttribute("aria-current", "page");
  });

  it("filtra por búsqueda y muestra la dirección bajo el nombre", () => {
    render(<Harness initial={{ q: "terminal" }} />);
    expect(bodyRows()).toHaveLength(1);
    expect(screen.getByText("Av. Grecia 1200")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Paginación de paraderos" })).toBeNull();
  });

  it("filtra por estado", () => {
    render(<Harness initial={{ status: "inactivos" }} />);
    expect(screen.getByText("Mostrando 1–5 de 5")).toBeInTheDocument();
  });

  it("ordena al pulsar la cabecera y lo refleja en aria-sort", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const header = screen.getByRole("columnheader", { name: /Código/ });
    expect(header).toHaveAttribute("aria-sort", "ascending");
    await user.click(within(header).getByRole("button"));
    expect(header).toHaveAttribute("aria-sort", "descending");
    expect(within(bodyRows()[0]!).getByText("P23")).toBeInTheDocument();
  });

  it("ofrece limpiar filtros cuando nada coincide", async () => {
    const user = userEvent.setup();
    render(<Harness initial={{ q: "no existe" }} />);
    expect(screen.getByText(/Ningún paradero coincide/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(bodyRows()).toHaveLength(10);
  });

  it("muestra el error con reintento", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(
      <StopsTable
        stops={undefined}
        loading={false}
        error="No se pudo conectar con la API de VoyBus"
        state={DEFAULT_VIEW_STATE}
        onChange={vi.fn()}
        onRetry={onRetry}
        onAction={vi.fn()}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
