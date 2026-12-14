import { z } from "zod";

export const DELETE_REASONS = [
  "Ya no uso la app",
  "Prefiero otra app",
  "Preocupaciones de privacidad",
  "Problemas técnicos",
  "Otro",
] as const;

export const DELETE_DETAILS_MAX = 500;

export const deleteAccountSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Escribe el correo de la cuenta que quieres eliminar.")
    .pipe(z.email("Escribe un correo válido, por ejemplo nombre@dominio.cl.")),
  reason: z.enum(DELETE_REASONS, { error: "Elige un motivo de la lista." }).optional(),
  details: z
    .string()
    .trim()
    .max(DELETE_DETAILS_MAX, "Los comentarios admiten hasta 500 caracteres.")
    .optional(),
  confirmed: z
    .boolean()
    .refine((value) => value, "Confirma que entiendes que la eliminación es permanente."),
});

export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;
