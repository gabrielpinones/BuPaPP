import { z } from 'zod';

// VIA-01/VIA-02: la vinculación solo recibe el código del vehículo (QR o
// manual, C46: sin ubicación del pasajero) y la solicitud solo el paradero.
export const schemas = {
  createLinkage: z.object({
    linkCode: z.string().trim().min(1).max(32),
    method: z.enum(['QR', 'CODE']),
  }),
  previewLinkage: z.object({
    linkCode: z.string().trim().min(1).max(32),
  }),
  createStopRequest: z.object({
    stopId: z.number().int().positive(),
  }),
  idempotencyKey: z
    .string()
    .trim()
    .min(8, 'La clave de idempotencia debe tener al menos 8 caracteres')
    .max(128),
};
