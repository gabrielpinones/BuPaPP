import { describe, expect, it } from "vitest";
import { monthLabel, toPassengersSeries, toSectorSeries, toTopStopsSeries } from "./stats-series";

describe("monthLabel", () => {
  it("formatea el mes en es-CL", () => {
    expect(monthLabel("2026-03")).toBe("mar 2026");
    expect(monthLabel("2025-12")).toBe("dic 2025");
  });

  it("devuelve la entrada si no es YYYY-MM", () => {
    expect(monthLabel("marzo")).toBe("marzo");
  });
});

describe("series", () => {
  it("convierte pasajeros por mes", () => {
    expect(toPassengersSeries([{ month: "2026-01", count: 4 }])).toEqual([
      { month: "2026-01", label: "ene 2026", pasajeros: 4 },
    ]);
  });

  it("arma la dona con etiquetas y color por sector", () => {
    const series = toSectorSeries({ NORTE: 3, CENTRO: 5, SUR: 0 });
    expect(series.map((slice) => [slice.label, slice.paraderos])).toEqual([
      ["Norte", 3],
      ["Centro", 5],
      ["Sur", 0],
    ]);
    expect(new Set(series.map((slice) => slice.fill)).size).toBe(3);
    expect(series[0]?.fill).toMatch(/^var\(--chart-\d\)$/);
  });

  it("etiqueta las barras con código y nombre", () => {
    expect(
      toTopStopsSeries([{ stopId: 7, code: "P07", name: "Mall", sector: "SUR", count: 12 }]),
    ).toEqual([{ stopId: 7, label: "P07 · Mall", code: "P07", name: "Mall", solicitudes: 12 }]);
  });
});
