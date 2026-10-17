import { z } from 'zod';
import { SHIFT_STATUS } from '../../db/enums.js';

// Validaciones del módulo VEH (C53 a C64). La descripción del estado del
// vehículo es obligatoria y de al menos 10 caracteres en «operativo con
// observaciones» y «fuera de servicio» (C58); «operativo» no la lleva.

export const schemas = {
  listShifts: z.object({
    status: z.enum(SHIFT_STATUS).optional(),
    page: z.coerce.number().int().min(1).optional(),
    pageSize: z.coerce.number().int().min(1).optional(),
  }),

  startShift: z
    .object({
      // El conductor puede registrar estos tres estados (C59); MAINTENANCE
      // y volver a OPERATIVE fuera del inicio son del admin.
      vehicleStatus: z.enum(['OPERATIONAL', 'OPERATIONAL_WITH_OBSERVATIONS', 'OUT_OF_SERVICE']),
      reason: z.string().trim().max(1000).optional(),
    })
    .refine((body) => body.vehicleStatus === 'OPERATIONAL' || (body.reason ?? '').length >= 10, {
      message: 'La descripción es obligatoria con al menos 10 caracteres (C58)',
      path: ['reason'],
    }),

  vehicleStatus: z.object({
    status: z.enum(['OPERATIONAL_WITH_OBSERVATIONS', 'OUT_OF_SERVICE']),
    // Descripción obligatoria con al menos 10 caracteres (C58).
    reason: z.string().trim().min(10).max(1000),
  }),

  finishTrip: z.object({
    reasonNote: z.string().trim().min(1).max(1000).optional(),
  }),

  justification: z.object({
    justification: z.string().trim().min(1).max(2000),
  }),

  incident: z.object({
    type: z.enum(['VEHICLE', 'ROUTE']),
    severity: z.enum(['LOW', 'MEDIUM', 'HIGH']),
    description: z.string().trim().min(1).max(2000),
  }),
};
