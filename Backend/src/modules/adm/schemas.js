import { z } from 'zod';
import { normalizePlate } from '../../shared/plate.js';
import { ROUTE_SCHEDULES_MAX, SETTINGS_LIMITS } from '../../config/constants.js';
import {
  ACCOUNT_STATUS,
  INCIDENT_STATUS,
  INCIDENT_TYPE,
  SEVERITY,
  SHIFT_STATUS,
  STOP_SECTOR,
  VEHICLE_STATUS,
} from '../../db/enums.js';

// Validaciones del módulo ADM (C07, C13, C26, C36, C40, C45, C55, C59,
// C65–C76). Los conflictos con efectos en cascada usan force=true.

const rut = z.string().regex(/^\d{6,9}-[0-9kK]$/, 'RUT con dígito verificador (12345678-9)');
// El largo se mide sobre la patente normalizada: «----» quedaría vacía.
const licensePlate = z.string().trim().transform(normalizePlate).pipe(z.string().min(4).max(12));

// Ficha del paradero (migración 013): todo opcional en alta y edición, porque la
// app móvil no la envía. null borra el valor; un texto vacío también.
const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullable()
    .optional();

const stopCatalog = {
  sector: z.enum(STOP_SECTOR).optional(),
  description: optionalText(600),
  address: optionalText(120),
  amenities: z.array(z.string().trim().min(1).max(40)).max(10).nullable().optional(),
  accessibility: optionalText(200),
  landmark: optionalText(120),
  imageUrl: z
    .preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
      z
        .url({ protocol: /^https?$/, error: 'URL http o https válida' })
        .max(255)
        .nullable(),
    )
    .optional(),
};

const timeHHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

const routeStops = z
  .array(z.object({ stopId: z.number().int().positive() }))
  .min(2)
  .max(50)
  .refine((stops) => new Set(stops.map((s) => s.stopId)).size === stops.length, {
    message: 'El recorrido no puede repetir paraderos (C68)',
  });

const routeSchedules = z
  .array(
    z.object({
      dayOfWeek: z.number().int().min(0).max(6),
      startTime: timeHHMM,
      endTime: timeHHMM,
    }),
  )
  .max(ROUTE_SCHEDULES_MAX);

// Los filtros de estado son enumeraciones y no cadenas libres: en PostgreSQL un
// valor ajeno revienta la consulta del enum con un 500 en vez de dar una lista vacía.
export const schemas = {
  listDriversQuery: z.object({
    status: z.enum(ACCOUNT_STATUS).optional(),
    page: z.coerce.number().int().min(1).optional(),
    pageSize: z.coerce.number().int().min(1).optional(),
  }),

  // Listados con filtros propios: zod descarta las claves que no declara, así
  // que cada filtro que el servicio lee debe estar aquí.
  pageQuery: z.object({
    page: z.coerce.number().int().min(1).optional(),
    pageSize: z.coerce.number().int().min(1).optional(),
  }),

  listIncidentsQuery: z.object({
    status: z.enum(INCIDENT_STATUS).optional(),
    severity: z.enum(SEVERITY).optional(),
    type: z.enum(INCIDENT_TYPE).optional(),
    page: z.coerce.number().int().min(1).optional(),
    pageSize: z.coerce.number().int().min(1).optional(),
  }),

  listVehiclesQuery: z.object({
    status: z.enum(VEHICLE_STATUS).optional(),
    isEnabled: z.enum(['true', 'false']).optional(),
    page: z.coerce.number().int().min(1).optional(),
    pageSize: z.coerce.number().int().min(1).optional(),
  }),

  listShiftsQuery: z.object({
    status: z.enum(SHIFT_STATUS).optional(),
    driverId: z.coerce.number().int().positive().optional(),
    page: z.coerce.number().int().min(1).optional(),
    pageSize: z.coerce.number().int().min(1).optional(),
  }),

  createDriver: z.object({
    name: z.string().trim().min(2).max(50),
    email: z.string().trim().toLowerCase().email(),
    rut,
    phone: z
      .string()
      .regex(/^\+?[1-9]\d{7,14}$/)
      .optional(),
  }),

  updateDriver: z.object({
    name: z.string().trim().min(2).max(50).optional(),
    rut: rut.optional(),
    phone: z
      .string()
      .regex(/^\+?[1-9]\d{7,14}$/)
      .nullable()
      .optional(),
  }),

  createVehicle: z.object({
    identifier: z.string().trim().min(1).max(20),
    licensePlate,
    capacity: z.number().int().min(1).max(200),
  }),

  updateVehicle: z.object({
    identifier: z.string().trim().min(1).max(20).optional(),
    licensePlate: licensePlate.optional(),
    capacity: z.number().int().min(1).max(200).optional(),
    isEnabled: z.boolean().optional(),
  }),

  vehicleStatus: z.object({
    status: z.enum(['MAINTENANCE', 'OPERATIONAL']),
    reason: z.string().trim().max(1000).optional(),
  }),

  createShift: z.object({
    driverId: z.number().int().positive(),
    vehicleId: z.number().int().positive(),
    scheduledStart: z.string().datetime(),
    scheduledEnd: z.string().datetime(),
    trips: z
      .array(
        z.object({
          routeId: z.number().int().positive(),
          scheduledStart: z.string().datetime(),
          sequence: z.number().int().min(1).optional(),
        }),
      )
      .max(30)
      .optional(),
  }),

  updateShift: z.object({
    driverId: z.number().int().positive().optional(),
    vehicleId: z.number().int().positive().optional(),
    scheduledStart: z.string().datetime().optional(),
    scheduledEnd: z.string().datetime().optional(),
  }),

  addTrip: z.object({
    routeId: z.number().int().positive(),
    scheduledStart: z.string().datetime(),
    sequence: z.number().int().min(1).optional(),
  }),

  updateTrip: z.object({
    routeId: z.number().int().positive().optional(),
    scheduledStart: z.string().datetime().optional(),
    sequence: z.number().int().min(1).optional(),
  }),

  reassignVehicle: z.object({
    vehicleId: z.number().int().positive(),
  }),

  createLine: z.object({
    code: z.string().trim().min(1).max(10),
    name: z.string().trim().min(2).max(60),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  }),

  updateLine: z.object({
    name: z.string().trim().min(2).max(60).optional(),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
  }),

  createStop: z.object({
    code: z.string().trim().min(1).max(10),
    name: z.string().trim().min(2).max(60),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    ...stopCatalog,
  }),

  updateStop: z.object({
    name: z.string().trim().min(2).max(60).optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    isActive: z.boolean().optional(),
    ...stopCatalog,
  }),

  createRoute: z.object({
    lineId: z.number().int().positive(),
    direction: z.enum(['OUTBOUND', 'INBOUND']),
    stops: routeStops,
    schedules: routeSchedules,
  }),

  updateRoute: z.object({
    stops: routeStops.optional(),
    schedules: routeSchedules.optional(),
  }),

  reviewIncident: z.object({
    adminNote: z.string().trim().max(1000).optional(),
  }),

  metricsQuery: z.object({
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
    lineId: z.coerce.number().int().positive().optional(),
  }),

  // C04, C74: tolerancia y umbrales de ubicación atrasada y perdida. Todos
  // opcionales, pero al menos uno; que la perdida sea posterior a la atrasada se
  // valida en el servicio con los valores vigentes.
  updateSettings: z
    .object({
      toleranceMinutes: z
        .number()
        .int()
        .min(SETTINGS_LIMITS.TOLERANCE_MINUTES.MIN)
        .max(SETTINGS_LIMITS.TOLERANCE_MINUTES.MAX)
        .optional(),
      staleLocationSeconds: z
        .number()
        .int()
        .min(SETTINGS_LIMITS.STALE_LOCATION_SECONDS.MIN)
        .max(SETTINGS_LIMITS.STALE_LOCATION_SECONDS.MAX)
        .optional(),
      lostLocationSeconds: z
        .number()
        .int()
        .min(SETTINGS_LIMITS.LOST_LOCATION_SECONDS.MIN)
        .max(SETTINGS_LIMITS.LOST_LOCATION_SECONDS.MAX)
        .optional(),
    })
    .refine((body) => Object.keys(body).length > 0, {
      message: 'Indica al menos un parámetro',
    }),
};
