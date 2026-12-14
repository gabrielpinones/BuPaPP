import { describe, expect, it } from "vitest";
import { makeStop } from "./fixtures";
import {
  EMPTY_STOP_FORM,
  serverFieldOf,
  stopFormSchema,
  stopToFormValues,
  toCreatePayload,
  toPatchPayload,
  type StopFormValues,
} from "./stop-form";

const valid: StopFormValues = {
  ...EMPTY_STOP_FORM,
  code: " P40 ",
  name: "Costanera Sur",
  latitude: "-23,6600",
  longitude: "-70.4012",
  amenities: "techo, banca, ,  iluminación ",
};

function messages(values: StopFormValues, mode: "create" | "edit" = "create") {
  const result = stopFormSchema(mode).safeParse(values);
  return result.success
    ? {}
    : Object.fromEntries(result.error.issues.map((i) => [i.path[0], i.message]));
}

describe("stopFormSchema", () => {
  it("acepta un formulario válido con coma decimal", () => {
    expect(messages(valid)).toEqual({});
  });

  it("exige código solo al crear", () => {
    expect(messages({ ...valid, code: "" })).toHaveProperty("code");
    expect(messages({ ...valid, code: "" }, "edit")).not.toHaveProperty("code");
  });

  it("rechaza coordenadas fuera de Antofagasta con un mensaje claro", () => {
    expect(messages({ ...valid, latitude: "-33.45" }).latitude).toBe(
      "La latitud debe estar entre -24 y -23.3 (Antofagasta).",
    );
    expect(messages({ ...valid, longitude: "abc" }).longitude).toMatch(/número decimal/);
    expect(messages({ ...valid, latitude: "" }).latitude).toBe("Ingresa la latitud.");
  });

  it("valida la URL de imagen solo si viene", () => {
    expect(messages({ ...valid, imageUrl: "" })).toEqual({});
    expect(messages({ ...valid, imageUrl: "ftp://x.cl/a.jpg" })).toHaveProperty("imageUrl");
    expect(messages({ ...valid, imageUrl: "https://x.cl/a.jpg" })).toEqual({});
  });

  it("limita la cantidad de equipamiento", () => {
    const many = Array.from({ length: 11 }, (_, i) => `e${i}`).join(",");
    expect(messages({ ...valid, amenities: many })).toHaveProperty("amenities");
  });
});

describe("toCreatePayload", () => {
  it("convierte números, separa el equipamiento y omite lo vacío", () => {
    expect(toCreatePayload(valid)).toEqual({
      code: "P40",
      name: "Costanera Sur",
      latitude: -23.66,
      longitude: -70.4012,
      amenities: ["techo", "banca", "iluminación"],
    });
  });

  it("envía el sector solo si no es automático", () => {
    expect(toCreatePayload({ ...valid, sector: "SUR" }).sector).toBe("SUR");
  });
});

describe("toPatchPayload", () => {
  const stop = makeStop({
    id: 5,
    name: "Mall",
    latitude: -23.6,
    longitude: -70.39,
    sector: "CENTRO",
    address: "Av. Grecia 1",
    amenities: ["techo"],
  });

  it("queda vacío si nada cambió", () => {
    expect(toPatchPayload(stop, stopToFormValues(stop))).toEqual({});
  });

  it("envía solo lo que cambió y null para borrar", () => {
    const values = {
      ...stopToFormValues(stop),
      name: "Mall Plaza",
      address: "",
      amenities: "",
      isActive: false,
    };
    expect(toPatchPayload(stop, values)).toEqual({
      name: "Mall Plaza",
      address: null,
      amenities: null,
      isActive: false,
    });
  });
});

describe("serverFieldOf", () => {
  it("mapea la ruta del detalle al campo del formulario", () => {
    expect(serverFieldOf("amenities.2")).toBe("amenities");
    expect(serverFieldOf("latitude")).toBe("latitude");
    expect(serverFieldOf("searchText")).toBeNull();
  });
});
