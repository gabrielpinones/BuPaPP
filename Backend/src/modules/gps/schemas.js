import { z } from 'zod';
import { GPS_BATCH_MAX } from '../../config/constants.js';

// Lote de posiciones del conductor (C54): cada lectura lleva su hora y,
// opcionalmente, la precisión del GPS en metros.
export const schemas = {
  locations: z.object({
    locations: z
      .array(
        z.object({
          latitude: z.number().min(-90).max(90),
          longitude: z.number().min(-180).max(180),
          accuracyM: z.number().positive().max(1000).optional(),
          recordedAt: z.string().datetime({ offset: true }),
        }),
      )
      .min(1, 'El lote no puede estar vacío')
      .max(GPS_BATCH_MAX, `El lote admite hasta ${GPS_BATCH_MAX} posiciones`),
  }),
};
