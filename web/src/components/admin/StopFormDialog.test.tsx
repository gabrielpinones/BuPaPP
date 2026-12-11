import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { makeStop } from "@/lib/admin/fixtures";
import { StopFormDialog } from "./StopFormDialog";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderDialog(stop = null as ReturnType<typeof makeStop> | null) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <StopFormDialog open stop={stop} onOpenChange={vi.fn()} />
    </QueryClientProvider>,
  );
}

describe("StopFormDialog", () => {
  it("muestra los errores por campo y no llama a la API", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderDialog();

    await user.type(screen.getByLabelText("Latitud"), "-33.45");
    await user.click(screen.getByRole("button", { name: "Crear paradero" }));

    expect(await screen.findByText("Ingresa el código del paradero.")).toBeInTheDocument();
    expect(screen.getByText("El nombre necesita al menos 2 caracteres.")).toBeInTheDocument();
    expect(
      screen.getByText("La latitud debe estar entre -24 y -23.3 (Antofagasta)."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Latitud")).toHaveAttribute("aria-invalid", "true");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asigna al campo el error 400 del servidor", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", "http://api.test/api/v1");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          {
            error: {
              code: "VALIDATION_ERROR",
              message: "La solicitud no es válida",
              details: [{ path: "imageUrl", message: "URL http o https válida" }],
            },
          },
          { status: 400 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderDialog();

    await user.type(screen.getByLabelText("Código"), "P99");
    await user.type(screen.getByLabelText("Nombre"), "Costanera");
    await user.type(screen.getByLabelText("Latitud"), "-23.65");
    await user.type(screen.getByLabelText("Longitud"), "-70.40");
    await user.click(screen.getByRole("button", { name: "Crear paradero" }));

    expect(await screen.findByText("URL http o https válida")).toBeInTheDocument();
    expect(screen.getByLabelText("URL de imagen")).toHaveAttribute("aria-invalid", "true");
    vi.unstubAllEnvs();
  });

  it("al editar no muestra el código como campo editable y ofrece el estado", () => {
    renderDialog(makeStop({ id: 3, code: "P03", name: "Mall" }));
    expect(screen.getByRole("heading", { name: "Editar paradero P03" })).toBeInTheDocument();
    expect(screen.getByLabelText("Código")).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: /Paradero activo/ })).toBeChecked();
  });
});
