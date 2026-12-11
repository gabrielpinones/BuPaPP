import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { DateTime } from 'luxon';
import { Sequelize } from 'sequelize';
import { sequelize, applySqlitePragmas, runTransactionsOneAtATime } from '../src/db/connection.js';
import { createMigrator, createSeeder } from '../src/db/migrator.js';
import { createApp } from '../src/app.js';
import { Stop, StopRequest, User } from '../src/db/models/index.js';
import { schemas } from '../src/modules/adm/schemas.js';
import { up as seedStopCatalog } from '../src/db/seeders/003-stop-catalog.js';
import { STOP_CATALOG } from '../src/db/seeders/data/stop-catalog.js';
import { overview as overviewService } from '../src/modules/adm/metrics.service.js';
import { seedDemoStats } from '../src/db/demoStats.js';
import { BUSINESS_TIMEZONE } from '../src/config/constants.js';

// Ficha del paradero (migración 013), GET /admin/stops, alta y edición con los
// campos nuevos, resumen del panel (GET /admin/stats/overview), seeder 003 y
// datos de demostración de los gráficos.

const app = createApp();
const agent = () => request(app);
let admin;
let driver;

const CONTRACT_KEYS = [
  'id',
  'code',
  'name',
  'latitude',
  'longitude',
  'isActive',
  'sector',
  'description',
  'address',
  'amenities',
  'accessibility',
  'landmark',
  'imageUrl',
  'createdAt',
].sort();

async function login(identifier) {
  const response = await agent()
    .post('/api/v1/auth/login')
    .send({ identifier, password: process.env.ADMIN_SEED_PASSWORD });
  expect(response.status).toBe(200);
  return response.body.token;
}

const get = (path, token) => agent().get(path).set('Authorization', `Bearer ${token}`);
const post = (path, token, body) =>
  agent().post(path).set('Authorization', `Bearer ${token}`).send(body);
const patch = (path, token, body) =>
  agent().patch(path).set('Authorization', `Bearer ${token}`).send(body);

const overview = async () => {
  const response = await get('/api/v1/admin/stats/overview', admin);
  expect(response.status).toBe(200);
  return response.body;
};

const createPassenger = (email, createdAt) =>
  User.create({
    role: 'PASSENGER',
    name: 'Pasajero de prueba',
    email,
    authProvider: 'EMAIL',
    passwordHash: 'x',
    termsAcceptedAt: createdAt,
    createdAt,
  });

beforeAll(async () => {
  await applySqlitePragmas(sequelize);
  await createMigrator(sequelize).up();
  await createSeeder(sequelize).up();
  admin = await login('admin@voybus.cl');
  driver = await login('carolina.rojas@voybus.cl');
});

afterAll(async () => {
  await sequelize.close();
});

describe('migración 013', () => {
  it('rellena el sector por latitud y created_at, y down quita las columnas', async () => {
    const db = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
    runTransactionsOneAtATime(db);
    await applySqlitePragmas(db);
    const migrator = createMigrator(db);
    await migrator.up({ to: '012-stop-requests-idempotency-per-linkage.js' });
    await db.query(
      `INSERT INTO stops (code, name, latitude, longitude, is_active, search_text) VALUES
       ('N1', 'Norte', -23.58, -70.38, 1, 'n1'),
       ('C1', 'Centro', -23.645, -70.39, 1, 'c1'),
       ('S1', 'Sur', -23.69, -70.41, 1, 's1')`,
    );
    const before = Date.now();
    await migrator.up();

    const rows = await db.query('SELECT code, sector, created_at, amenities FROM stops', {
      type: db.QueryTypes.SELECT,
    });
    const sectors = Object.fromEntries(rows.map((row) => [row.code, row.sector]));
    expect(sectors).toEqual({ N1: 'NORTE', C1: 'CENTRO', S1: 'SUR' });
    for (const row of rows) {
      expect(row.amenities).toBeNull();
      // En UTC con el formato de Sequelize: el lector de SQLite ignora otro desfase.
      expect(row.created_at).toMatch(/ \+00:00$/);
      expect(new Date(row.created_at).getTime()).toBeGreaterThanOrEqual(before - 1000);
    }

    await migrator.down();
    const columns = Object.keys(await db.getQueryInterface().describeTable('stops'));
    for (const column of ['sector', 'description', 'amenities', 'image_url', 'created_at']) {
      expect(columns).not.toContain(column);
    }
    await db.close();
  });

  it('el modelo guarda y lee los campos nuevos con created_at por defecto', async () => {
    const stop = await Stop.create({
      code: 'MOD1',
      name: 'Modelo',
      latitude: -23.65,
      longitude: -70.4,
      searchText: 'mod1 modelo',
      amenities: ['refugio', 'asiento'],
      imageUrl: 'https://example.org/foto.jpg',
    });
    const fresh = await Stop.findByPk(stop.id);
    expect(fresh.sector).toBe('CENTRO');
    expect(fresh.amenities).toEqual(['refugio', 'asiento']);
    expect(fresh.imageUrl).toBe('https://example.org/foto.jpg');
    expect(fresh.createdAt).toBeInstanceOf(Date);
  });
});

describe('esquemas de la ficha del paradero', () => {
  const base = { code: 'SCH1', name: 'Paradero', latitude: -23.65, longitude: -70.4 };

  it('acepta el alta sin ficha y con ficha completa', () => {
    expect(schemas.createStop.safeParse(base).success).toBe(true);
    const full = schemas.createStop.parse({
      ...base,
      sector: 'SUR',
      description: 'Frente al mar',
      address: 'Av. Grecia 100',
      amenities: ['refugio', 'luminaria'],
      accessibility: 'Rampa',
      landmark: 'Balneario',
      imageUrl: 'https://upload.wikimedia.org/foto.jpg',
    });
    expect(full.sector).toBe('SUR');
    expect(schemas.updateStop.safeParse({}).success).toBe(true);
  });

  it('convierte el texto vacío en null y acepta null para borrar', () => {
    const parsed = schemas.updateStop.parse({
      description: '   ',
      imageUrl: null,
      amenities: null,
    });
    expect(parsed).toEqual({ description: null, imageUrl: null, amenities: null });
  });

  it('una URL de imagen vacía borra el valor como los demás textos', () => {
    expect(schemas.updateStop.parse({ imageUrl: '  ' })).toEqual({ imageUrl: null });
  });

  it.each([
    ['sector desconocido', { sector: 'ESTE' }],
    ['URL sin http(s)', { imageUrl: 'ftp://example.org/a.jpg' }],
    ['URL javascript', { imageUrl: 'javascript:alert(1)' }],
    ['texto que no es URL', { imageUrl: 'foto.jpg' }],
    ['más de 10 equipamientos', { amenities: Array.from({ length: 11 }, (_, i) => `a${i}`) }],
    ['equipamiento largo', { amenities: ['x'.repeat(41)] }],
    ['equipamiento vacío', { amenities: [''] }],
    ['descripción larga', { description: 'x'.repeat(601) }],
    ['dirección larga', { address: 'x'.repeat(121) }],
    ['accesibilidad larga', { accessibility: 'x'.repeat(201) }],
    ['referencia larga', { landmark: 'x'.repeat(121) }],
  ])('rechaza %s', (_label, extra) => {
    expect(schemas.createStop.safeParse({ ...base, ...extra }).success).toBe(false);
    expect(schemas.updateStop.safeParse(extra).success).toBe(false);
  });
});

describe('GET /admin/stops', () => {
  it('devuelve todos los paraderos, también los inactivos, con la forma del contrato', async () => {
    const inactive = await Stop.create({
      code: 'INA1',
      name: 'Inactivo',
      latitude: -23.6,
      longitude: -70.39,
      isActive: false,
      searchText: 'ina1 inactivo',
    });
    const response = await get('/api/v1/admin/stops', admin);
    expect(response.status).toBe(200);
    expect(response.body.length).toBe(await Stop.count());
    for (const stop of response.body) {
      expect(Object.keys(stop).sort()).toEqual(CONTRACT_KEYS);
      expect(Array.isArray(stop.amenities)).toBe(true);
      expect(new Date(stop.createdAt).toISOString()).toBe(stop.createdAt);
    }
    expect(response.body.find((stop) => stop.id === inactive.id)).toMatchObject({
      isActive: false,
      sector: 'CENTRO',
      amenities: [],
      description: null,
    });
    const codes = response.body.map((stop) => stop.code);
    expect(codes).toEqual([...codes].sort());
  });

  it('responde 401 sin sesión y 403 sin rol de administrador', async () => {
    await agent().get('/api/v1/admin/stops').expect(401);
    await get('/api/v1/admin/stops', driver).expect(403);
    await agent().get('/api/v1/admin/stats/overview').expect(401);
    await get('/api/v1/admin/stats/overview', driver).expect(403);
  });

  it('la consulta pública no cambia de forma', async () => {
    const response = await agent().get('/api/v1/stops').expect(200);
    expect(Object.keys(response.body[0]).sort()).toEqual(
      ['code', 'id', 'latitude', 'longitude', 'name'].sort(),
    );
  });
});

describe('alta y edición con la ficha', () => {
  it('crea sin ficha (app móvil): sector deducido de la latitud y amenities vacío', async () => {
    const response = await post('/api/v1/admin/stops', admin, {
      code: 'APP1',
      name: 'Desde la app',
      latitude: -23.59,
      longitude: -70.38,
    });
    expect(response.status).toBe(201);
    expect(Object.keys(response.body).sort()).toEqual(CONTRACT_KEYS);
    expect(response.body).toMatchObject({ sector: 'NORTE', amenities: [], imageUrl: null });
  });

  it('al mover un paradero sin indicar sector, lo recalcula según la latitud', async () => {
    const created = await post('/api/v1/admin/stops', admin, {
      code: 'MOV1',
      name: 'Paradero que se mueve',
      latitude: -23.59,
      longitude: -70.38,
    });
    expect(created.body.sector).toBe('NORTE');
    const moved = await patch(`/api/v1/admin/stops/${created.body.id}`, admin, { latitude: -23.7 });
    expect(moved.status).toBe(200);
    expect(moved.body.sector).toBe('SUR');
    const explicit = await patch(`/api/v1/admin/stops/${created.body.id}`, admin, {
      latitude: -23.59,
      sector: 'CENTRO',
    });
    expect(explicit.body.sector).toBe('CENTRO');
  });

  it('crea y edita con la ficha completa; null borra y lo omitido se conserva', async () => {
    const created = await post('/api/v1/admin/stops', admin, {
      code: 'WEB1',
      name: 'Desde la web',
      latitude: -23.65,
      longitude: -70.4,
      sector: 'SUR',
      description: 'Descripción',
      address: 'Calle 1',
      amenities: ['refugio'],
      accessibility: 'Rampa',
      landmark: 'Plaza',
      imageUrl: 'https://upload.wikimedia.org/foto.jpg',
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ sector: 'SUR', amenities: ['refugio'] });

    const updated = await patch(`/api/v1/admin/stops/${created.body.id}`, admin, {
      imageUrl: null,
      amenities: ['refugio', 'asiento'],
      sector: 'CENTRO',
    });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({
      imageUrl: null,
      amenities: ['refugio', 'asiento'],
      sector: 'CENTRO',
      description: 'Descripción',
      landmark: 'Plaza',
    });

    const listed = (await get('/api/v1/admin/stops', admin)).body.find(
      (stop) => stop.id === created.body.id,
    );
    expect(listed).toEqual(updated.body);
  });

  it('edita sin ficha (app móvil) y responde 400 con datos inválidos', async () => {
    const stop = await Stop.findOne({ where: { code: 'APP1' } });
    const renamed = await patch(`/api/v1/admin/stops/${stop.id}`, admin, { name: 'Renombrado' });
    expect(renamed.status).toBe(200);
    expect(renamed.body.name).toBe('Renombrado');

    const invalid = await patch(`/api/v1/admin/stops/${stop.id}`, admin, {
      imageUrl: 'no-es-url',
    });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('DELETE de un paradero en un recorrido responde 409 IN_USE', async () => {
    const stop = await Stop.findOne({ where: { code: 'P01' } });
    const response = await agent()
      .delete(`/api/v1/admin/stops/${stop.id}`)
      .set('Authorization', `Bearer ${admin}`);
    expect(response.status).toBe(409);
    expect(response.body.error).toMatchObject({
      code: 'IN_USE',
      message: 'El paradero está usado en recorridos; solo se desactiva (C69)',
    });
  });
});

describe('seeder 003 del catálogo', () => {
  it('completa la ficha de los paraderos del seed y no duplica al repetirse', async () => {
    const p01 = await Stop.findOne({ where: { code: 'P01' } });
    expect(p01.description).toBeTruthy();
    expect(p01.amenities.length).toBeGreaterThan(0);
    const catalog = await Stop.findAll({ where: { code: STOP_CATALOG.map((s) => s.code) } });
    expect(catalog).toHaveLength(STOP_CATALOG.length);
    expect(new Set(catalog.map((stop) => stop.sector))).toEqual(
      new Set(['NORTE', 'CENTRO', 'SUR']),
    );

    await p01.update({ description: 'Editada por el admin' });
    const total = await Stop.count();
    await seedStopCatalog({ context: sequelize.getQueryInterface() });
    expect(await Stop.count()).toBe(total);
    expect((await p01.reload()).description).toBe('Editada por el admin');
  });

  it('no rellena la ficha de un paradero con el código pero otro nombre y lugar', async () => {
    const p15 = await Stop.findOne({ where: { code: 'P15' } });
    const original = {
      name: p15.name,
      latitude: p15.latitude,
      longitude: p15.longitude,
      description: p15.description,
    };
    await p15.update({
      name: 'Otro paradero',
      latitude: -23.7,
      longitude: -70.42,
      description: null,
    });
    const total = await Stop.count();
    await seedStopCatalog({ context: sequelize.getQueryInterface() });
    expect(await Stop.count()).toBe(total);
    expect((await p15.reload()).description).toBeNull();

    await p15.update({ name: 'AV. RENDIC / LATORRE' });
    await seedStopCatalog({ context: sequelize.getQueryInterface() });
    expect((await p15.reload()).description).toBeTruthy();
    await p15.update(original);
  });
});

describe('GET /admin/stats/overview', () => {
  it('entrega la forma del contrato con 12 meses consecutivos y ceros', async () => {
    const body = await overview();
    expect(Object.keys(body).sort()).toEqual(
      [
        'linesActive',
        'passengers',
        'passengersByMonth',
        'stopRequests',
        'stops',
        'topRequestedStops',
      ].sort(),
    );
    expect(Object.keys(body.stops.bySector)).toEqual(['NORTE', 'CENTRO', 'SUR']);
    expect(body.stops.total).toBe(body.stops.active + body.stops.inactive);
    expect(body.linesActive).toBe(3);

    const current = DateTime.now().setZone(BUSINESS_TIMEZONE).startOf('month');
    expect(body.passengersByMonth.map((entry) => entry.month)).toEqual(
      Array.from({ length: 12 }, (_, i) => current.minus({ months: 11 - i }).toFormat('yyyy-MM')),
    );
    expect(body.passengersByMonth.some((entry) => entry.count === 0)).toBe(true);
  });

  it('cuenta las altas de pasajeros por mes y las de este mes', async () => {
    const before = await overview();
    const threeMonthsAgo = DateTime.now()
      .setZone(BUSINESS_TIMEZONE)
      .startOf('month')
      .minus({ months: 3 })
      .plus({ days: 2 });
    await createPassenger('stats.hoy@voybus.cl', new Date());
    await createPassenger('stats.antes@voybus.cl', threeMonthsAgo.toJSDate());
    const after = await overview();

    expect(after.passengers.total).toBe(before.passengers.total + 2);
    expect(after.passengers.newThisMonth).toBe(before.passengers.newThisMonth + 1);
    expect(after.passengersByMonth[11].count).toBe(before.passengersByMonth[11].count + 1);
    expect(after.passengersByMonth[8].count).toBe(before.passengersByMonth[8].count + 1);
  });

  it('asigna el mes en hora de Chile en los bordes (horario de verano)', async () => {
    const now = new Date('2026-12-15T12:00:00Z');
    const before = await overviewService(now);
    await createPassenger('stats.borde1@voybus.cl', new Date('2026-12-01T02:59:00Z'));
    await createPassenger('stats.borde2@voybus.cl', new Date('2026-12-01T03:00:00Z'));
    const after = await overviewService(now);
    const count = (body, month) => body.passengersByMonth.find((e) => e.month === month).count;
    expect(count(after, '2026-11')).toBe(count(before, '2026-11') + 1);
    expect(count(after, '2026-12')).toBe(count(before, '2026-12') + 1);
    expect(after.passengersByMonth).toHaveLength(12);
  });

  it('los contadores por sector cambian al crear y al desactivar un paradero', async () => {
    const before = await overview();
    const created = await post('/api/v1/admin/stops', admin, {
      code: 'SEC1',
      name: 'Sector sur',
      latitude: -23.7,
      longitude: -70.42,
    });
    const afterCreate = await overview();
    expect(afterCreate.stops.total).toBe(before.stops.total + 1);
    expect(afterCreate.stops.active).toBe(before.stops.active + 1);
    expect(afterCreate.stops.bySector.SUR).toBe(before.stops.bySector.SUR + 1);

    await patch(`/api/v1/admin/stops/${created.body.id}`, admin, { isActive: false });
    const afterDeactivate = await overview();
    expect(afterDeactivate.stops.active).toBe(before.stops.active);
    expect(afterDeactivate.stops.inactive).toBe(before.stops.inactive + 1);
  });

  it('con los datos demo ordena el top de solicitudes y es idempotente', async () => {
    const first = await seedDemoStats();
    expect(first.passengers).toBe(150);
    expect(first.requests).toBeGreaterThan(0);

    const body = await overview();
    expect(body.stopRequests.total).toBe(await StopRequest.count());
    expect(body.topRequestedStops.length).toBeGreaterThan(0);
    expect(body.topRequestedStops.length).toBeLessThanOrEqual(8);
    const counts = body.topRequestedStops.map((entry) => entry.count);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    expect(counts.every((count) => count > 0)).toBe(true);
    for (const entry of body.topRequestedStops) {
      expect(Object.keys(entry).sort()).toEqual(['code', 'count', 'name', 'sector', 'stopId']);
    }
    expect(body.passengersByMonth.reduce((sum, entry) => sum + entry.count, 0)).toBeGreaterThan(
      150,
    );

    const again = await seedDemoStats();
    expect(again.passengers).toBe(0);
    expect(again.skipped).toBeTruthy();
    expect(await StopRequest.count()).toBe(body.stopRequests.total);
  });
});
