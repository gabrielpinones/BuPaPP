import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { parse } from 'dotenv';
import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import { envSchema, LEAKED_PASSWORD_BCRYPT, LEAKED_SECRET_SHA256 } from '../src/config/env.js';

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

describe('secretos filtrados', () => {
  // Los valores reales no pueden estar en el repositorio: se prueba agregando
  // huellas de valores propios a las mismas listas que consulta la validación.
  const leakedSecret = randomBytes(32).toString('hex');
  const leakedKey = randomBytes(32).toString('hex');
  const leakedPassword = 'clave-filtrada-1';
  const sha256 = (value) => createHash('sha256').update(value).digest('hex');

  it('las listas guardan solo huellas', () => {
    expect(LEAKED_SECRET_SHA256.size).toBe(2);
    for (const hash of LEAKED_SECRET_SHA256) expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(LEAKED_PASSWORD_BCRYPT).toHaveLength(1);
    expect(LEAKED_PASSWORD_BCRYPT[0]).toMatch(/^\$2b\$12\$/);
  });

  it('producción rechaza claves y contraseña filtradas; desarrollo no', () => {
    LEAKED_SECRET_SHA256.add(sha256(leakedSecret));
    LEAKED_SECRET_SHA256.add(sha256(leakedKey));
    LEAKED_PASSWORD_BCRYPT.push(bcrypt.hashSync(leakedPassword, 4));
    try {
      const leaked = {
        JWT_SECRET: leakedSecret,
        TOTP_ENCRYPTION_KEY: leakedKey,
        ADMIN_SEED_PASSWORD: leakedPassword,
      };
      const result = envSchema.safeParse({ ...production, ...leaked });
      expect(result.success).toBe(false);
      expect(failedPaths(result).sort()).toEqual([
        'ADMIN_SEED_PASSWORD',
        'JWT_SECRET',
        'TOTP_ENCRYPTION_KEY',
      ]);
      expect(result.error.issues[0].message).toMatch(/se filtró/);

      const dev = envSchema.safeParse({ ...production, ...leaked, NODE_ENV: 'development' });
      expect(dev.success).toBe(true);
    } finally {
      LEAKED_SECRET_SHA256.delete(sha256(leakedSecret));
      LEAKED_SECRET_SHA256.delete(sha256(leakedKey));
      LEAKED_PASSWORD_BCRYPT.pop();
    }
  });

  it('acepta una contraseña de seed propia', () => {
    const result = envSchema.safeParse({ ...production, ADMIN_SEED_PASSWORD: 'otra-clave-propia' });
    expect(result.success).toBe(true);
  });
});
