import { describe, expect, it } from "vitest";
import { makeStop } from "./fixtures";
import { filterStops, paginate, sortStops } from "./stops-query";

const stops = [
  makeStop({
    id: 1,
    code: "P01",
    name: "Plaza Colón",
    address: "Av. Brasil 100",
    sector: "CENTRO",
  }),
  makeStop({ id: 2, code: "P02", name: "Terminal Norte", sector: "NORTE", isActive: false }),
  makeStop({
    id: 3,
    code: "P10",
    name: "Hospital",
    landmark: "Frente a la Clínica Antofagasta",
    sector: "SUR",
  }),
  makeStop({ id: 4, code: "P03", name: "Avenida Angamos", sector: "SUR" }),
];

const all = { search: "", sector: null, status: "todos" } as const;

describe("filterStops", () => {
  it("busca sin tildes ni mayúsculas en código, nombre, dirección y referencia", () => {
    expect(filterStops(stops, { ...all, search: "COLON" }).map((s) => s.id)).toEqual([1]);
    expect(filterStops(stops, { ...all, search: "brasil" }).map((s) => s.id)).toEqual([1]);
    expect(filterStops(stops, { ...all, search: "clinica" }).map((s) => s.id)).toEqual([3]);
    expect(filterStops(stops, { ...all, search: "p1" }).map((s) => s.id)).toEqual([3]);
  });

  it("filtra por sector y estado", () => {
    expect(filterStops(stops, { ...all, sector: "SUR" }).map((s) => s.id)).toEqual([3, 4]);
    expect(filterStops(stops, { ...all, status: "inactivos" }).map((s) => s.id)).toEqual([2]);
    expect(filterStops(stops, { ...all, status: "activos" })).toHaveLength(3);
  });

  it("devuelve todo con filtros vacíos", () => {
    expect(filterStops(stops, { ...all, search: "   " })).toHaveLength(4);
  });
});

describe("sortStops", () => {
  it("ordena el código con números naturales", () => {
    expect(sortStops(stops, { key: "code", dir: "asc" }).map((s) => s.code)).toEqual([
      "P01",
      "P02",
      "P03",
      "P10",
    ]);
  });

  it("ordena por nombre descendente y por sector norte-centro-sur", () => {
    expect(sortStops(stops, { key: "name", dir: "desc" })[0]?.name).toBe("Terminal Norte");
    expect(sortStops(stops, { key: "sector", dir: "asc" }).map((s) => s.sector)).toEqual([
      "NORTE",
      "CENTRO",
      "SUR",
      "SUR",
    ]);
  });

  it("ordena por fecha de alta sin mutar la entrada", () => {
    const copy = [...stops];
    expect(sortStops(stops, { key: "createdAt", dir: "desc" })[0]?.id).toBe(4);
    expect(stops).toEqual(copy);
  });
});

describe("paginate", () => {
  const items = Array.from({ length: 23 }, (_, index) => index);

  it("corta la página pedida", () => {
    expect(paginate(items, 3, 10)).toEqual({
      items: [20, 21, 22],
      page: 3,
      pageCount: 3,
      total: 23,
    });
  });

  it("acota la página fuera de rango", () => {
    expect(paginate(items, 9, 10).page).toBe(3);
    expect(paginate(items, 0, 10).page).toBe(1);
    expect(paginate(items, Number.NaN, 10).page).toBe(1);
  });

  it("deja una página vacía si no hay elementos", () => {
    expect(paginate([], 2, 10)).toEqual({ items: [], page: 1, pageCount: 1, total: 0 });
  });
});
