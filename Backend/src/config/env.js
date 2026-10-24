import 'dotenv/config';
import { z } from 'zod';
import './zod.js';

// Configuración por variables de entorno, validada al arrancar: si falta una
// obligatoria el proceso termina de inmediato con el detalle de cada variable.
const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    BODY_LIMIT: z.string().default('1mb'),
    CORS_ORIGIN: z.string().default('*'),
    LOG_LEVEL: z.enum(['error', 'warn', 'info', 'http', 'debug']).default('info'),

    DB_DIALECT: z.enum(['sqlite', 'postgres']).default('sqlite'),
    DB_STORAGE: z.string().min(1).default('data/voybus.sqlite'),
    DATABASE_URL: z.string().url().optional(),

    JWT_SECRET: z.string().min(32, 'debe tener al menos 32 caracteres'),
    TOTP_ENCRYPTION_KEY: z
      .string()
      .regex(/^[0-9a-fA-F]{64}$/, 'debe ser 32 bytes en hexadecimal (64 caracteres)'),
    ADMIN_SEED_EMAIL: z.string().email('debe ser un correo válido'),
    ADMIN_SEED_PASSWORD: z.string().min(8).optional(),

    // Fases posteriores: opcionales hasta que su fase las use.
    GOOGLE_CLIENT_ID: z.string().optional(),
    ORS_API_KEY: z.string().optional(),
    EXPO_ACCESS_TOKEN: z.string().optional(),
    SMTP_HOST: z.string().default('localhost'),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
    MAIL_FROM: z.string().default('VoyBus <no-reply@voybus.cl>'),
    PUBLIC_BASE_URL: z.string().url().default('http://localhost:3000'),
  })
  .superRefine((env, ctx) => {
    if (env.DB_DIALECT === 'postgres' && !env.DATABASE_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_URL'],
        message: 'es obligatoria cuando DB_DIALECT=postgres',
      });
    }
  });

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  console.error('Variables de entorno inválidas o faltantes:');
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  }
  console.error('Revisa .env contra .env.example.');
  process.exit(1);
}

export const env = parsed.data;
