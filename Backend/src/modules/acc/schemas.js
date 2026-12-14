import { z } from 'zod';
import { validatePassword } from '../../shared/password.js';
import { ALIAS } from '../../config/constants.js';

// Esquemas zod del módulo ACC. Todos los mensajes van en español (C28) y la
// contraseña informa qué requisitos faltan (C21).

// Contraseña de C09 con el detalle de requisitos para la app.
export const passwordSchema = z.string().superRefine((value, ctx) => {
  const { missing } = validatePassword(value);
  for (const requirement of missing) {
    ctx.addIssue({
      code: 'custom',
      message: `La contraseña no cumple el requisito ${requirement}`,
    });
  }
});

// Objeto con password + confirmación que deben coincidir (ACC-01, ACC-04).
export const withConfirmedPassword = (shape) =>
  z
    .object({ ...shape, password: passwordSchema, confirmPassword: z.string() })
    .refine((data) => data.password === data.confirmPassword, {
      message: 'La confirmación no coincide con la contraseña',
      path: ['confirmPassword'],
    });

export const normalizeEmail = (value) => value.trim().toLowerCase();

const email = z.string().email('El correo no es válido').max(254).transform(normalizeEmail);
const phone = z
  .string()
  .regex(/^\+[1-9]\d{7,14}$/, 'El teléfono debe estar en formato E.164 (+569...)');
const code6 = z.string().regex(/^\d{6}$/, 'El código tiene 6 dígitos');
const token = z.string().min(10);
const termsAccepted = z.literal(true, { error: 'Debes aceptar los términos' });

// Nombre visible: 2 a 50 caracteres, letras con tildes, espacios, apóstrofo
// y guion (propuesta del equipo, C23).
const name = z
  .string()
  .min(2, 'El nombre debe tener al menos 2 caracteres')
  .max(50, 'El nombre puede tener hasta 50 caracteres')
  .regex(
    /^[\p{L}][\p{L} '-]*$/u,
    'El nombre solo puede tener letras, espacios, apóstrofos y guiones',
  );

const alias = z
  .string()
  .regex(ALIAS.RE, 'El alias debe tener 1 a 15 letras o números, sin espacios');

const identifier = z.string().min(3).describe('Correo o teléfono en E.164');

export const schemas = {
  registerEmail: withConfirmedPassword({ name, email, termsAccepted }),
  registerPhone: withConfirmedPassword({ name, phone, termsAccepted }),
  google: z.object({ idToken: z.string().min(20) }),
  verify: z
    .object({ email: email.optional(), phone: phone.optional(), code: code6 })
    .refine((data) => Boolean(data.email) !== Boolean(data.phone), {
      message: 'Envía exactamente uno: email o phone',
      path: ['email'],
    }),
  resendCode: z
    .object({ email: email.optional(), phone: phone.optional() })
    .refine((data) => Boolean(data.email) !== Boolean(data.phone), {
      message: 'Envía exactamente uno: email o phone',
      path: ['email'],
    }),
  // El identificador es un correo si tiene @; si no, un teléfono.
  login: z
    .object({ identifier, password: z.string().min(1, 'La contraseña es obligatoria') })
    .transform(({ identifier, password }) =>
      identifier.includes('@')
        ? { email: normalizeEmail(identifier), password }
        : { phone: identifier.trim(), password },
    ),
  twoFactorLogin: z.object({ pendingToken: token, code: code6 }),
  forgotPassword: z.object({ email }),
  resetPassword: withConfirmedPassword({ token }),
  phoneRecoveryRequest: z.object({ phone }),
  phoneRecoveryConfirm: withConfirmedPassword({ phone, code: code6 }),
  activateDriver: withConfirmedPassword({ token }),
  changePassword: withConfirmedPassword({ currentPassword: z.string().min(1) }).refine(
    (data) => data.password !== data.currentPassword,
    { message: 'La nueva contraseña debe ser distinta de la actual', path: ['password'] },
  ),
  // Activar el factor pide volver a autenticarse: la contraseña o, en una cuenta de
  // Google (sin contraseña), un ID token reciente.
  twoFactorEnable: z
    .object({ password: z.string().min(1).optional(), idToken: z.string().min(20).optional() })
    .refine((data) => Boolean(data.password) || Boolean(data.idToken), {
      message: 'Envía la contraseña o el idToken de Google',
      path: ['password'],
    }),
  twoFactorConfirm: z.object({ code: code6 }),
  profileUpdate: z.object({ name: name.optional(), alias: alias.nullable().optional() }),
  emailChangeRequest: z.object({ newEmail: email, password: z.string().min(1) }),
  emailChangeVerify: z.object({ code: code6 }),
  // Eliminar la cuenta propia: qué campo exige depende del proveedor y del 2FA, y
  // eso lo decide el servicio (EMAIL y PHONE: password; GOOGLE: idToken reciente).
  accountDeletion: z.object({
    password: z.string().min(1, 'La contraseña es obligatoria').optional(),
    idToken: z.string().min(1).optional(),
    code: code6.optional(),
  }),
  preferences: z.object({
    theme: z.enum(['LIGHT', 'DARK', 'AUTO']),
    notificationsByType: z.record(z.string(), z.boolean()).optional(),
  }),
  historyQuery: z.object({
    page: z.coerce.number().int().min(1).optional(),
    pageSize: z.coerce.number().int().min(1).optional(),
    // Días en calendario de America/Santiago (C32: un día = from = to).
    from: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    to: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    lineId: z.coerce.number().int().positive().optional(),
  }),
};
