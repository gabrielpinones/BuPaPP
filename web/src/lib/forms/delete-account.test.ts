import { describe, expect, it } from "vitest";
import {
  DELETE_DETAILS_MAX,
  DELETE_REASONS,
  deleteAccountSchema,
} from "./delete-account";

const valid = { email: "ana@correo.cl", confirmed: true };

function messages(input: unknown) {
  const result = deleteAccountSchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

describe("deleteAccountSchema", () => {
  it("acepta solo correo y confirmación", () => {
    expect(deleteAccountSchema.safeParse(valid).success).toBe(true);
  });

  it("acepta motivo y comentarios opcionales", () => {
    const result = deleteAccountSchema.safeParse({
      ...valid,
      reason: "Otro",
      details: "Me mudé de ciudad.",
    });
    expect(result.success).toBe(true);
  });

  it.each(DELETE_REASONS)("acepta el motivo «%s»", (reason) => {
    expect(deleteAccountSchema.safeParse({ ...valid, reason }).success).toBe(true);
  });

  it("rechaza un motivo fuera de la lista", () => {
    expect(messages({ ...valid, reason: "Me aburrí" })).toContain(
      "Elige un motivo de la lista.",
    );
  });

  it("pide el correo y rechaza formatos inválidos", () => {
    expect(messages({ ...valid, email: "" })).toContain(
      "Escribe el correo de la cuenta que quieres eliminar.",
    );
    expect(messages({ ...valid, email: "ana@correo" })).toHaveLength(1);
    expect(messages({ ...valid, email: "ana correo.cl" })).toHaveLength(1);
  });

  it("recorta espacios del correo", () => {
    const result = deleteAccountSchema.parse({ ...valid, email: "  ana@correo.cl " });
    expect(result.email).toBe("ana@correo.cl");
  });

  it("admite hasta 500 caracteres en los comentarios", () => {
    const atLimit = "x".repeat(DELETE_DETAILS_MAX);
    expect(deleteAccountSchema.safeParse({ ...valid, details: atLimit }).success).toBe(true);
    expect(messages({ ...valid, details: `${atLimit}x` })).toContain(
      "Los comentarios admiten hasta 500 caracteres.",
    );
  });

  it("rechaza la confirmación en false", () => {
    expect(messages({ ...valid, confirmed: false })).toContain(
      "Confirma que entiendes que la eliminación es permanente.",
    );
  });
});
