import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { sequelize, applySqlitePragmas } from '../src/db/connection.js';
import { createMigrator, createSeeder } from '../src/db/migrator.js';
import { createApp } from '../src/app.js';
import { openapiDocument } from '../src/docs/openapi.js';
import { env } from '../src/config/env.js';
import { parseId } from '../src/shared/params.js';

// Ids de la URL: Number.parseInt('abc') es NaN y una consulta con NaN revienta
// en la base, así que un id mal escrito daba 500. parseId los vuelve 400.

describe('parseId', () => {
  it('acepta enteros positivos escritos con dígitos', () => {
    expect(parseId('1')).toBe(1);
    expect(parseId('42')).toBe(42);
    expect(parseId('9007199254740991')).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('rechaza lo demás con un 400', () => {
    for (const bad of [
      'abc',
      '',
      ' 1',
      '1 ',
      '-1',
      '+1',
      '1.5',
      '1e3',
      '0x10',
      '9007199254740993',
      '99999999999999999999',
      undefined,
    ]) {
      expect(() => parseId(bad), String(bad)).toThrow(
        expect.objectContaining({ status: 400, code: 'VALIDATION_ERROR' }),
      );
    }
  });
});

describe('rutas con id en la URL', () => {
  const app = createApp();
  const tokens = {};

  beforeAll(async () => {
    await applySqlitePragmas(sequelize);
    await createMigrator(sequelize).up();
    await createSeeder(sequelize).up();
    const login = async (identifier) =>
      (
        await request(app)
          .post('/api/v1/auth/login')
          .send({ identifier, password: process.env.ADMIN_SEED_PASSWORD })
          .expect(200)
      ).body.token;
    tokens.admin = await login(env.ADMIN_SEED_EMAIL);
    tokens.driver = await login('carolina.rojas@voybus.cl');
    tokens.guest = (await request(app).post('/api/v1/guest/sessions').expect(201)).body.token;
  });

  afterAll(async () => {
    await sequelize.close();
  });

  // Rol con el que se prueba cada ruta, para que el 403 no tape el id.
  const tokenFor = (path) => {
    if (path.startsWith('/admin/')) return tokens.admin;
    if (['/driver/', '/me/', '/notifications/'].some((prefix) => path.startsWith(prefix))) {
      return tokens.driver;
    }
    if (path.startsWith('/links')) return tokens.guest;
    if (path.endsWith('/live')) return tokens.guest;
    return null; // /lines/{id} y /stops/{id} son públicas
  };

  const routes = Object.entries(openapiDocument.paths)
    .filter(([path]) => path.includes('{') && !path.startsWith('/uploads/'))
    .filter(([path]) => !path.startsWith('/push-tokens/'))
    .flatMap(([path, item]) =>
      ['get', 'post', 'put', 'patch', 'delete']
        .filter((method) => item[method])
        .map((method) => ({ method, path })),
    );

  it('cubre las rutas documentadas con id', () => {
    expect(routes.length).toBeGreaterThanOrEqual(50);
  });

  it('un id que no es un número responde 400 en todas, y nunca 500', async () => {
    const statuses = {};
    for (const { method, path } of routes) {
      const url = `/api/v1${path.replace(/\{\w+\}/g, 'abc')}`;
      const call = request(app)[method](url);
      const token = tokenFor(path);
      if (token) call.set('Authorization', `Bearer ${token}`);
      const response = await call.send({});
      statuses[`${method.toUpperCase()} ${path}`] = response.status;
    }
    const failing = Object.entries(statuses).filter(([, status]) => status !== 400);
    expect(failing).toEqual([]);
  });
});
