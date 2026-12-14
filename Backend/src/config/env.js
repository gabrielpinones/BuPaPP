import 'dotenv/config';
import { createHash } from 'node:crypto';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import './zod.js';

// Secretos que no protegen nada: el valor de ejemplo que tuvo .env.example y
// los de un solo carácter repetido (p. ej. una clave de ceros). Producción los
// rechaza, porque cualquiera que lea el repositorio los conoce.
const EXAMPLE_JWT_SECRET_PREFIX = 'cambia-esto';
const isSingleCharacter = (value) => /^(.)\1*$/.test(value);

// Secretos que se subieron por error a una rama (Backend/.env, 28-11-2026) y
// quedan expuestos aunque se borren del historial. Se guarda solo su huella:
// SHA-256 para las claves aleatorias de 64 caracteres y bcrypt para la
// contraseña, que es corta y una huella rápida permitiría recuperarla.
export const LEAKED_SECRET_SHA256 = new Set([
  'ea0f7c7f3babaa44c6a37b7fe581888b486227ab4424af21e1b0d08d68e876d4', // JWT_SECRET
  '910141a8b0d8fcac7e8de32abbac86aa48ec24973581ac484d655d91ef7921da', // TOTP_ENCRYPTION_KEY
]);
export const LEAKED_PASSWORD_BCRYPT = [
  '$2b$12$UOYsoKp2AZVcFZZytoStZOiP5p6OCCzmtK9a2Rhmht3d18NCfxhMu', // ADMIN_SEED_PASSWORD
];
const isLeakedSecret = (value) =>
  LEAKED_SECRET_SHA256.has(createHash('sha256').update(value).digest('hex'));
const isLeakedPassword = (value) =>
  LEAKED_PASSWORD_BCRYPT.some((hash) => bcrypt.compareSync(value, hash));
const LEAKED_MESSAGE = 'se filtró en el repositorio; genera uno nuevo con openssl rand -hex 32';

// Configuración por variables de entorno, validada al arrancar: si falta una
// obligatoria el proceso termina de inmediato con el detalle de cada variable.
export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    BODY_LIMIT: z.string().default('1mb'),
    CORS_ORIGIN: z.string().default('*'),
    // Saltos de proxy inverso de confianza (nginx, un PaaS) delante de la API; 0 si
    // se expone directo. Define de dónde sale la IP de cada solicitud (req.ip), que
    // usan los límites por IP: sin esto, tras un proxy todos comparten la del proxy.
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    LOG_LEVEL: z.enum(['error', 'warn', 'info', 'http', 'debug']).default('info'),

    DB_DIALECT: z.enum(['sqlite', 'postgres']).default('sqlite'),
    DB_STORAGE: z.string().min(1).default('data/voybus.sqlite'),
    DATABASE_URL: z.string().url().optional(),

    // Carpeta de las fotos subidas (perfil e incidencias), relativa al directorio de
    // trabajo; en un despliegue va en un volumen que sobreviva a los reinicios.
    UPLOADS_DIR: z.string().min(1).default('uploads'),

    JWT_SECRET: z.string().min(32, 'debe tener al menos 32 caracteres'),
    TOTP_ENCRYPTION_KEY: z
      .string()
      .regex(/^[0-9a-fA-F]{64}$/, 'debe ser 32 bytes en hexadecimal (64 caracteres)'),
    ADMIN_SEED_EMAIL: z.string().email('debe ser un correo válido'),
    ADMIN_SEED_PASSWORD: z.string().min(8).optional(),
    // Fuerza (true) o impide (false) el catálogo de demostración del seed; sin
    // valor, se siembra salvo en producción (ver seeders/002-demo-data.js).
    SEED_DEMO_DATA: z.stringbool().optional(),

    // Fases posteriores: opcionales hasta que su fase las use.
    GOOGLE_CLIENT_ID: z.string().optional(),
    ORS_API_KEY: z.string().optional(),
    EXPO_ACCESS_TOKEN: z.string().optional(),
    SMTP_HOST: z.string().default('localhost'),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
    MAIL_FROM: z.string().default('VoyBus <no-reply@voybus.cl>'),
    // Sin barras finales: con una, los enlaces de correo salían como //api/v1/... y no
    // enrutaban.
    PUBLIC_BASE_URL: z
      .string()
      .url()
      .default('http://localhost:3000')
      .transform((value) => value.replace(/\/+$/, '')),
  })
  .superRefine((env, ctx) => {
    if (env.DB_DIALECT === 'postgres' && !env.DATABASE_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_URL'],
        message: 'es obligatoria cuando DB_DIALECT=postgres',
      });
    }
    if (env.NODE_ENV === 'production') {
      if (
        env.JWT_SECRET.startsWith(EXAMPLE_JWT_SECRET_PREFIX) ||
        isSingleCharacter(env.JWT_SECRET)
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['JWT_SECRET'],
          message:
            'es un valor de ejemplo; en producción genera uno propio con openssl rand -hex 32',
        });
      }
      for (const key of ['JWT_SECRET', 'TOTP_ENCRYPTION_KEY']) {
        if (isLeakedSecret(env[key])) {
          ctx.addIssue({ code: 'custom', path: [key], message: LEAKED_MESSAGE });
        }
      }
      if (env.ADMIN_SEED_PASSWORD && isLeakedPassword(env.ADMIN_SEED_PASSWORD)) {
        ctx.addIssue({ code: 'custom', path: ['ADMIN_SEED_PASSWORD'], message: LEAKED_MESSAGE });
      }
      if (isSingleCharacter(env.TOTP_ENCRYPTION_KEY)) {
        ctx.addIssue({
          code: 'custom',
          path: ['TOTP_ENCRYPTION_KEY'],
          message:
            'no puede ser un solo carácter repetido (p. ej. ceros); genera una con openssl rand -hex 32',
        });
      }
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Variables de entorno inválidas o faltantes:');
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  }
  console.error('Revisa .env contra .env.example.');
  process.exit(1);
}

export const env = parsed.data;
