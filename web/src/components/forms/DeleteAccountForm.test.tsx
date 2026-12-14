import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DeleteAccountForm } from "./DeleteAccountForm";

afterEach(cleanup);

async function fillValidForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Correo de la cuenta"), "ana@correo.cl");
  await user.click(
    screen.getByRole("checkbox", { name: /Entiendo que la eliminación es permanente/ }),
  );
  await user.click(screen.getByRole("button", { name: "Solicitar eliminación" }));
}

describe("DeleteAccountForm", () => {
  it("muestra los errores al enviar vacío y no abre el diálogo", async () => {
    const user = userEvent.setup();
    render(<DeleteAccountForm />);

    await user.click(screen.getByRole("button", { name: "Solicitar eliminación" }));

    expect(
      await screen.findByText("Escribe el correo de la cuenta que quieres eliminar."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Confirma que entiendes que la eliminación es permanente."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Correo de la cuenta")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("rechaza un correo con formato inválido", async () => {
    const user = userEvent.setup();
    render(<DeleteAccountForm />);

    await user.type(screen.getByLabelText("Correo de la cuenta"), "ana@correo");
    await user.click(screen.getByRole("button", { name: "Solicitar eliminación" }));

    expect(
      await screen.findByText("Escribe un correo válido, por ejemplo nombre@dominio.cl."),
    ).toBeInTheDocument();
  });

  it("con datos válidos abre el diálogo de confirmación", async () => {
    const user = userEvent.setup();
    render(<DeleteAccountForm />);

    await fillValidForm(user);

    const dialog = await screen.findByRole("alertdialog");
    expect(
      within(dialog).getByText("¿Eliminar la cuenta asociada a ana@correo.cl?"),
    ).toBeInTheDocument();
  });

  it("al cancelar el diálogo conserva el formulario", async () => {
    const user = userEvent.setup();
    render(<DeleteAccountForm />);

    await fillValidForm(user);
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Correo de la cuenta")).toHaveValue("ana@correo.cl");
  });

  it("al confirmar muestra la solicitud con número, correo y plazo", async () => {
    const user = userEvent.setup();
    render(<DeleteAccountForm />);

    await fillValidForm(user);
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Sí, eliminar cuenta" }));

    expect(
      await screen.findByText(
        "Recibimos tu solicitud de eliminación",
        {},
        { timeout: 3000 },
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/^EL-[0-9A-F]{6}$/)).toBeInTheDocument();
    expect(screen.getByText("ana@correo.cl")).toBeInTheDocument();
    expect(screen.getByText(/en un máximo de 30 días/)).toBeInTheDocument();
  });
});
