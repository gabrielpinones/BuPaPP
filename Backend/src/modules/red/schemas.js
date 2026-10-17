import { z } from 'zod';

// Esquemas zod del módulo RED (líneas, recorridos, paraderos, búsqueda).

const bbox = z
  .string()
  .regex(
    /^-?\d+(\.\d+)?,-?\d+(\.\d+)?,-?\d+(\.\d+)?,-?\d+(\.\d+)?$/,
    'bbox = minLon,minLat,maxLon,maxLat',
  );
const near = z.string().regex(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/, 'near = lat,lon');

export const schemas = {
  suspendLine: z.object({
    reason: z.string().trim().min(3, 'El motivo es obligatorio').max(200),
    expectedResumeAt: z.string().datetime({ offset: true }).optional(),
  }),
  stopsQuery: z
    .object({
      bbox: bbox.optional(),
      near: near.optional(),
      radiusM: z.coerce.number().int().min(50).max(10000).optional(),
      q: z.string().trim().min(2).max(100).optional(),
    })
    .refine((data) => !(data.bbox && data.near), {
      message: 'Usa bbox o near, no ambos',
      path: ['bbox'],
    }),
  searchQuery: z.object({
    q: z.string().trim().min(2, 'Escribe al menos 2 caracteres').max(100),
  }),
};
