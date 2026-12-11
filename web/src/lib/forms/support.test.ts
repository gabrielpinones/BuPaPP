import { describe, expect, it } from "vitest";
import {
  SUPPORT_DESCRIPTION_MAX,
  SUPPORT_DESCRIPTION_MIN,
  SUPPORT_SUBJECTS,
  supportSchema,
} from "./support";

const valid = {
  name: "Ana Pérez",
  email: "ana@correo.cl",
  subject: "Mapa y buses",
  description: "El bus de la línea 5 no aparece en el mapa desde hace un rato.",
};

function messages(input: unknown) {
  const result = supportSchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

describe("supportSchema", () => {
  it("acepta una consulta válida", () => {
    expect(supportSchema.safeParse(valid).success).toBe(true);
  });

  it.each(SUPPORT_SUBJECTS)("acepta el asunto «%s»", (subject) => {
    expect(supportSchema.safeParse({ ...valid, subject }).success).toBe(true);
  });

  it("recorta espacios en nombre, correo y descripción", () => {
    const result = supportSchema.parse({
      ...valid,
      name: "  Ana  ",
      email: "  ana@correo.cl ",
      description: `  ${valid.description}  `,
    });
    expect(result.name).toBe("Ana");
    expect(result.email).toBe("ana@correo.cl");
    expect(result.description).toBe(valid.description);
  });

  it("rechaza un nombre vacío o de un carácter", () => {
    expect(messages({ ...valid, name: "" })).toContain(
      "Escribe tu nombre (mínimo 2 caracteres).",
    );
    expect(messages({ ...valid, name: "A" })).toHaveLength(1);
  });

  it("rechaza un nombre de más de 80 caracteres", () => {
    expect(supportSchema.safeParse({ ...valid, name: "a".repeat(80) }).success).toBe(true);
    expect(messages({ ...valid, name: "a".repeat(81) })).toContain(
      "El nombre admite hasta 80 caracteres.",
    );
  });

  it("pide el correo y rechaza formatos inválidos", () => {
    expect(messages({ ...valid, email: "" })).toContain("Escribe tu correo electrónico.");
    expect(messages({ ...valid, email: "ana@" })).toContain(
      "Escribe un correo válido, por ejemplo nombre@dominio.cl.",
    );
    expect(messages({ ...valid, email: "sin-arroba" })).toHaveLength(1);
  });

  it("rechaza un asunto fuera de la lista o ausente", () => {
    expect(messages({ ...valid, subject: "Otra cosa" })).toContain(
      "Elige un asunto de la lista.",
    );
    expect(messages({ ...valid, subject: undefined })).toContain(
      "Elige un asunto de la lista.",
    );
  });

  it("exige al menos 20 caracteres en la descripción", () => {
    const justEnough = "x".repeat(SUPPORT_DESCRIPTION_MIN);
    expect(supportSchema.safeParse({ ...valid, description: justEnough }).success).toBe(true);
    expect(
      messages({ ...valid, description: "x".repeat(SUPPORT_DESCRIPTION_MIN - 1) }),
    ).toHaveLength(1);
  });

  it("no cuenta los espacios de los bordes en el mínimo", () => {
    const padded = `${" ".repeat(15)}corto${" ".repeat(15)}`;
    expect(supportSchema.safeParse({ ...valid, description: padded }).success).toBe(false);
  });

  it("admite hasta 1000 caracteres en la descripción", () => {
    const atLimit = "x".repeat(SUPPORT_DESCRIPTION_MAX);
    expect(supportSchema.safeParse({ ...valid, description: atLimit }).success).toBe(true);
    expect(messages({ ...valid, description: `${atLimit}x` })).toContain(
      "La descripción admite hasta 1000 caracteres.",
    );
  });
});
