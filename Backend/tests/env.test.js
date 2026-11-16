import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { parse } from 'dotenv';
import { envSchema } from '../src/config/env.js';

// Validación del entorno: en producción no se aceptan secretos que cualquiera
// puede leer en el repositorio (el valor de ejemplo que tuvo .env.example, una
// clave de ceros), y una copia sin editar de .env.example no arranca nunca.

const production = {
  NODE_ENV: 'production',
  JWT_SECRET: 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2',
  TOTP_ENCRYPTION_KEY: '0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c4b5a69788796a5b4c3d2e1f0',
  ADMIN_SEED_EMAIL: 'ceo@voybus.cl',
};
const OLD_EXAMPLE_JWT_SECRET = 'cambia-esto-por-una-cadena-aleatoria-de-al-menos-32-caracteres';
const ZERO_KEY = '0'.repeat(64);

const failedPaths = (result) => result.error.issues.map((issue) => issue.path.join('.'));

describe('validación del entorno (producción)', () => {
  it('acepta secretos propios', () => {
    expect(envSchema.safeParse(production).success).toBe(true);
  });

  it('rechaza el JWT_SECRET que tuvo .env.example', () => {
    const result = envSchema.safeParse({ ...production, JWT_SECRET: OLD_EXAMPLE_JWT_SECRET });
    expect(result.success).toBe(false);
    expect(failedPaths(result)).toEqual(['JWT_SECRET']);
  });

  it('rechaza claves de un solo carácter repetido', () => {
    const result = envSchema.safeParse({
      ...production,
      JWT_SECRET: 'x'.repeat(40),
      TOTP_ENCRYPTION_KEY: ZERO_KEY,
    });
    expect(result.success).toBe(false);
    expect(failedPaths(result).sort()).toEqual(['JWT_SECRET', 'TOTP_ENCRYPTION_KEY']);
  });

  it('desarrollo y pruebas sí aceptan esos valores', () => {
    for (const NODE_ENV of ['development', 'test']) {
      const result = envSchema.safeParse({
        ...production,
        NODE_ENV,
        JWT_SECRET: OLD_EXAMPLE_JWT_SECRET,
        TOTP_ENCRYPTION_KEY: ZERO_KEY,
      });
      expect(result.success).toBe(true);
    }
  });
});

describe('.env.example', () => {
  const example = parse(fs.readFileSync(new URL('../.env.example', import.meta.url)));

  it('no arranca sin editar, ni en desarrollo ni en producción', () => {
    for (const NODE_ENV of ['development', 'production']) {
      const result = envSchema.safeParse({ ...example, NODE_ENV });
      expect(result.success).toBe(false);
      expect(failedPaths(result)).toEqual(
        expect.arrayContaining(['JWT_SECRET', 'TOTP_ENCRYPTION_KEY']),
      );
    }
  });
});

describe('PUBLIC_BASE_URL', () => {
  const base = { ...production, NODE_ENV: 'test' };

  it('quita las barras finales: los enlaces de correo no salen con //api/v1', () => {
    for (const given of ['https://voybus.cl/', 'https://voybus.cl///']) {
      const result = envSchema.safeParse({ ...base, PUBLIC_BASE_URL: given });
      expect(result.success).toBe(true);
      expect(result.data.PUBLIC_BASE_URL).toBe('https://voybus.cl');
    }
    const kept = envSchema.parse({ ...base, PUBLIC_BASE_URL: 'https://voybus.cl/app' });
    expect(kept.PUBLIC_BASE_URL).toBe('https://voybus.cl/app');
  });
});
