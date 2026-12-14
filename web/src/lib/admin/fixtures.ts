import type { AdminStop, Sector } from "@/lib/api/schemas";

export function makeStop(overrides: Partial<AdminStop> & { id: number }): AdminStop {
  const sectors: Sector[] = ["NORTE", "CENTRO", "SUR"];
  return {
    code: `P${String(overrides.id).padStart(2, "0")}`,
    name: `Paradero ${overrides.id}`,
    latitude: -23.65,
    longitude: -70.4,
    isActive: true,
    sector: sectors[overrides.id % 3] ?? "CENTRO",
    description: null,
    address: null,
    amenities: [],
    accessibility: null,
    landmark: null,
    imageUrl: null,
    createdAt: new Date(Date.UTC(2026, 0, overrides.id)).toISOString(),
    ...overrides,
  };
}
