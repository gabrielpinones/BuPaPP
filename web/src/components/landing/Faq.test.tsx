import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { faq } from "@/content/faq";

import { Faq } from "./Faq";

afterEach(cleanup);

describe("Faq", () => {
  it("muestra al menos 5 preguntas", () => {
    render(<Faq />);
    expect(faq.length).toBeGreaterThanOrEqual(5);
    expect(screen.getAllByRole("button")).toHaveLength(faq.length);
  });

  it("abre la respuesta y enlaza a la política de privacidad", async () => {
    render(<Faq />);
    await userEvent.click(screen.getByRole("button", { name: "¿Qué datos guardan?" }));
    expect(screen.getByRole("link", { name: "política de privacidad" })).toHaveAttribute("href", "/privacidad");
  });
});
