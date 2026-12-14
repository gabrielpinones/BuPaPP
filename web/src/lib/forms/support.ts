import { z } from "zod";

export const SUPPORT_SUBJECTS = [
  "Cuenta y acceso",
  "Mapa y buses",
  "Solicitud de parada",
  "Código QR",
  "Privacidad",
  "Otro",
] as const;

export const SUPPORT_NAME_MIN = 2;
export const SUPPORT_NAME_MAX = 80;
export const SUPPORT_DESCRIPTION_MIN = 20;
export const SUPPORT_DESCRIPTION_MAX = 1000;

export const supportSchema = z.object({
  name: z
    .string()
    .trim()
    .min(SUPPORT_NAME_MIN, "Escribe tu nombre (mínimo 2 caracteres).")
    .max(SUPPORT_NAME_MAX, "El nombre admite hasta 80 caracteres."),
  email: z
    .string()
    .trim()
    .min(1, "Escribe tu correo electrónico.")
    .pipe(z.email("Escribe un correo válido, por ejemplo nombre@dominio.cl.")),
  subject: z.enum(SUPPORT_SUBJECTS, { error: "Elige un asunto de la lista." }),
  description: z
    .string()
    .trim()
    .min(
      SUPPORT_DESCRIPTION_MIN,
      "Cuéntanos un poco más: la descripción necesita al menos 20 caracteres.",
    )
    .max(
      SUPPORT_DESCRIPTION_MAX,
      "La descripción admite hasta 1000 caracteres.",
    ),
});

export type SupportInput = z.infer<typeof supportSchema>;
