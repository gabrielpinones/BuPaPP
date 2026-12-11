import { z } from "zod";

export const SECTORS = ["NORTE", "CENTRO", "SUR"] as const;
export const sectorSchema = z.enum(SECTORS);
export type Sector = z.infer<typeof sectorSchema>;

export const adminStopSchema = z.object({
  id: z.number().int(),
  code: z.string(),
  name: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  isActive: z.boolean(),
  sector: sectorSchema,
  description: z.string().nullable(),
  address: z.string().nullable(),
  amenities: z.array(z.string()),
  accessibility: z.string().nullable(),
  landmark: z.string().nullable(),
  imageUrl: z.string().nullable(),
  createdAt: z.string(),
});
export type AdminStop = z.infer<typeof adminStopSchema>;

export const adminStopListSchema = z.array(adminStopSchema);

export const deleteStopResponseSchema = z.object({ deleted: z.literal(true) });

const count = z.number().int().nonnegative();

export const statsOverviewSchema = z.object({
  stops: z.object({
    total: count,
    active: count,
    inactive: count,
    bySector: z.object({ NORTE: count, CENTRO: count, SUR: count }),
  }),
  passengers: z.object({ total: count, newThisMonth: count }),
  passengersByMonth: z.array(z.object({ month: z.string().regex(/^\d{4}-\d{2}$/), count })),
  topRequestedStops: z.array(
    z.object({
      stopId: z.number().int(),
      code: z.string(),
      name: z.string(),
      sector: sectorSchema,
      count,
    }),
  ),
  stopRequests: z.object({ total: count, thisMonth: count }),
  linesActive: count,
});
export type StatsOverview = z.infer<typeof statsOverviewSchema>;

export const sessionUserSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  email: z.string().nullable(),
  role: z.string(),
});
export type SessionUser = z.infer<typeof sessionUserSchema>;

export const loginSuccessSchema = z.object({
  user: sessionUserSchema,
  token: z.string().min(1),
  expiresAt: z.string(),
});
export type LoginSuccess = z.infer<typeof loginSuccessSchema>;

export const loginResponseSchema = z.union([
  z.object({ twoFactorRequired: z.literal(true), pendingToken: z.string().min(1) }),
  loginSuccessSchema,
]);
export type LoginResponse = z.infer<typeof loginResponseSchema>;

export const apiErrorBodySchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});

export const fieldIssueSchema = z.array(z.object({ path: z.string(), message: z.string() }));
export type FieldIssue = z.infer<typeof fieldIssueSchema>[number];
