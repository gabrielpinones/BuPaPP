import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { StoreButtons } from "./StoreButtons";

afterEach(cleanup);

describe("StoreButtons", () => {
  it.each([
    ["Google Play", "VoyBus llegará pronto a Google Play"],
    ["App Store", "VoyBus llegará pronto a App Store"],
  ])("el botón de %s abre el diálogo", async (store, title) => {
    render(<StoreButtons />);
    await userEvent.click(screen.getByRole("button", { name: new RegExp(store) }));

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveAccessibleName(title);

    await userEvent.click(screen.getByRole("button", { name: "Entendido" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
