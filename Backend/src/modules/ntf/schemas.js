import { z } from 'zod';
import { NOTIFICATION_TYPE, PLATFORM } from '../../db/enums.js';

export const schemas = {
  listQuery: z.object({
    page: z.coerce.number().int().min(1).optional(),
    pageSize: z.coerce.number().int().min(1).optional(),
    unread: z.enum(['true', 'false']).optional(),
    type: z.enum(NOTIFICATION_TYPE).optional(),
  }),
  idParams: z.object({ id: z.coerce.number().int().positive() }),
  registerToken: z.object({
    token: z.string().trim().min(1).max(255),
    platform: z.enum(PLATFORM),
  }),
};
