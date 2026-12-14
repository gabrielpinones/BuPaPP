import { z } from "zod";
import { SECTORS, type AdminStop, type Sector } from "@/lib/api/schemas";

export const LAT_RANGE = { min: -24.0, max: -23.3 } as const;
export const LNG_RANGE = { min: -70.6, max: -70.2 } as const;

export const LIMITS = {
  code: 10,
  nameMin: 2,
  name: 60,
  description: 600,
  address: 120,
  accessibility: 200,
  landmark: 120,
  imageUrl: 255,
  amenities: 10,
  amenity: 40,
} as const;

export const AUTO_SECTOR = "AUTO";
export type SectorChoice = Sector | typeof AUTO_SECTOR;

export type StopFormMode = "create" | "edit";

export interface StopFormValues {
  code: string;
  name: string;
  sector: SectorChoice;
  latitude: string;
  longitude: string;
  description: string;
  address: string;
  amenities: string;
  accessibility: string;
  landmark: string;
  imageUrl: string;
  isActive: boolean;
}

export const EMPTY_STOP_FORM: StopFormValues = {
  code: "",
  name: "",
  sector: AUTO_SECTOR,
  latitude: "",
  longitude: "",
  description: "",
  address: "",
  amenities: "",
  accessibility: "",
  landmark: "",
  imageUrl: "",
  isActive: true,
};

export function parseCoordinate(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  return Number(normalized);
}

export function parseAmenities(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

const text = (max: number, label: string) =>
  z.string().trim().max(max, `${label} admite hasta ${max} caracteres.`);

const coordinate = (range: { min: number; max: number }, label: string, example: string) =>
  z.string().superRefine((value, ctx) => {
    if (!value.trim()) {
      ctx.addIssue({ code: "custom", message: `Ingresa la ${label}.` });
      return;
    }
    const parsed = parseCoordinate(value);
    if (parsed === null) {
      ctx.addIssue({ code: "custom", message: `Usa un número decimal, por ejemplo ${example}.` });
      return;
    }
    if (parsed < range.min || parsed > range.max) {
      ctx.addIssue({
        code: "custom",
        message: `La ${label} debe estar entre ${range.min} y ${range.max} (Antofagasta).`,
      });
    }
  });

export function stopFormSchema(mode: StopFormMode) {
  return z.object({
    code:
      mode === "create"
        ? z
            .string()
            .trim()
            .min(1, "Ingresa el código del paradero.")
            .max(LIMITS.code, `El código admite hasta ${LIMITS.code} caracteres.`)
        : z.string(),
    name: z
      .string()
      .trim()
      .min(LIMITS.nameMin, `El nombre necesita al menos ${LIMITS.nameMin} caracteres.`)
      .max(LIMITS.name, `El nombre admite hasta ${LIMITS.name} caracteres.`),
    sector: z.enum([AUTO_SECTOR, ...SECTORS]),
    latitude: coordinate(LAT_RANGE, "latitud", "-23.6509"),
    longitude: coordinate(LNG_RANGE, "longitud", "-70.3975"),
    description: text(LIMITS.description, "La descripción"),
    address: text(LIMITS.address, "La dirección"),
    amenities: z.string().superRefine((value, ctx) => {
      const items = parseAmenities(value);
      if (items.length > LIMITS.amenities) {
        ctx.addIssue({
          code: "custom",
          message: `Máximo ${LIMITS.amenities} elementos de equipamiento.`,
        });
      }
      if (items.some((item) => item.length > LIMITS.amenity)) {
        ctx.addIssue({
          code: "custom",
          message: `Cada elemento admite hasta ${LIMITS.amenity} caracteres.`,
        });
      }
    }),
    accessibility: text(LIMITS.accessibility, "La accesibilidad"),
    landmark: text(LIMITS.landmark, "La referencia"),
    imageUrl: z
      .string()
      .trim()
      .max(LIMITS.imageUrl, `La URL admite hasta ${LIMITS.imageUrl} caracteres.`)
      .refine(
        (value) => !value || isHttpUrl(value),
        "Usa una URL que empiece con http:// o https://.",
      ),
    isActive: z.boolean(),
  }) satisfies z.ZodType<StopFormValues>;
}

export interface StopCreatePayload {
  code: string;
  name: string;
  latitude: number;
  longitude: number;
  sector?: Sector;
  description?: string;
  address?: string;
  amenities?: string[];
  accessibility?: string;
  landmark?: string;
  imageUrl?: string;
}

export interface StopPatchPayload {
  name?: string;
  latitude?: number;
  longitude?: number;
  isActive?: boolean;
  sector?: Sector;
  description?: string | null;
  address?: string | null;
  amenities?: string[] | null;
  accessibility?: string | null;
  landmark?: string | null;
  imageUrl?: string | null;
}

const OPTIONAL_TEXT_FIELDS = [
  "description",
  "address",
  "accessibility",
  "landmark",
  "imageUrl",
] as const;

function nullableText(value: string): string | null {
  return value.trim() || null;
}

function toNumber(value: string): number {
  const parsed = parseCoordinate(value);
  if (parsed === null) throw new Error(`Coordenada inválida: ${value}`);
  return parsed;
}

export function toCreatePayload(values: StopFormValues): StopCreatePayload {
  const payload: StopCreatePayload = {
    code: values.code.trim(),
    name: values.name.trim(),
    latitude: toNumber(values.latitude),
    longitude: toNumber(values.longitude),
  };
  if (values.sector !== AUTO_SECTOR) payload.sector = values.sector;
  for (const field of OPTIONAL_TEXT_FIELDS) {
    const value = nullableText(values[field]);
    if (value !== null) payload[field] = value;
  }
  const amenities = parseAmenities(values.amenities);
  if (amenities.length > 0) payload.amenities = amenities;
  return payload;
}

export function stopToFormValues(stop: AdminStop): StopFormValues {
  return {
    code: stop.code,
    name: stop.name,
    sector: stop.sector,
    latitude: String(stop.latitude),
    longitude: String(stop.longitude),
    description: stop.description ?? "",
    address: stop.address ?? "",
    amenities: stop.amenities.join(", "),
    accessibility: stop.accessibility ?? "",
    landmark: stop.landmark ?? "",
    imageUrl: stop.imageUrl ?? "",
    isActive: stop.isActive,
  };
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

export function toPatchPayload(stop: AdminStop, values: StopFormValues): StopPatchPayload {
  const patch: StopPatchPayload = {};
  const name = values.name.trim();
  if (name !== stop.name) patch.name = name;
  const latitude = toNumber(values.latitude);
  if (latitude !== stop.latitude) patch.latitude = latitude;
  const longitude = toNumber(values.longitude);
  if (longitude !== stop.longitude) patch.longitude = longitude;
  if (values.sector !== AUTO_SECTOR && values.sector !== stop.sector) patch.sector = values.sector;
  if (values.isActive !== stop.isActive) patch.isActive = values.isActive;
  for (const field of OPTIONAL_TEXT_FIELDS) {
    const value = nullableText(values[field]);
    if (value !== stop[field]) patch[field] = value;
  }
  const amenities = parseAmenities(values.amenities);
  if (!sameList(amenities, stop.amenities))
    patch.amenities = amenities.length > 0 ? amenities : null;
  return patch;
}

const SERVER_FIELDS: ReadonlySet<string> = new Set<keyof StopFormValues>([
  "code",
  "name",
  "sector",
  "latitude",
  "longitude",
  "description",
  "address",
  "amenities",
  "accessibility",
  "landmark",
  "imageUrl",
  "isActive",
]);

/** «amenities.2» → «amenities»: el detalle de zod trae la ruta completa. */
export function serverFieldOf(path: string): keyof StopFormValues | null {
  const root = path.split(".")[0] ?? "";
  return SERVER_FIELDS.has(root) ? (root as keyof StopFormValues) : null;
}
