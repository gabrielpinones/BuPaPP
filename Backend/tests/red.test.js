import { beforeAll, afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { DateTime } from 'luxon';
import { sequelize, applySqlitePragmas } from '../src/db/connection.js';
import { createMigrator, createSeeder } from '../src/db/migrator.js';
import { createApp } from '../src/app.js';
import { clearRateLimits } from '../src/shared/rateLimit.js';
import { setRoutingProvider, RoutingProvider } from '../src/routing/index.js';
import {
  FavoriteLine,
  FavoriteStop,
  Line,
  Route,
  RouteSchedule,
  Stop,
} from '../src/db/models/index.js';
import { BUSINESS_TIMEZONE, NETWORK_RATE_LIMIT } from '../src/config/constants.js';
import { env } from '../src/config/env.js';
import { STOP_CATALOG } from '../src/db/seeders/data/stop-catalog.js';

// Suite del módulo RED (RED-01, RED-02, C34 a C40): consulta pública de
// líneas y paraderos, búsqueda normalizada, suspensión/reactivación admin
// (C37) y cálculo del trazado con el RoutingProvider (C35) sobre datos
// sembrados (3 líneas, 10 paraderos, 10 vehículos, conductores y turnos).

const app = createApp();
const agent = () => request(app);

let adminToken;

beforeAll(async () => {
  await applySqlitePragmas(sequelize);
  await createMigrator(sequelize).up();
  await createSeeder(sequelize).up();

  const login = await agent()
    .post('/api/v1/auth/login')
    .send({ identifier: env.ADMIN_SEED_EMAIL, password: process.env.ADMIN_SEED_PASSWORD });
  expect(login.status).toBe(200);
  adminToken = login.body.token;
});

beforeEach(() => {
  clearRateLimits();
});

afterAll(async () => {
  setRoutingProvider(null); // vuelve a crear el singleton por defecto
  await sequelize.close();
});

describe('seed del catálogo (convenciones, C44)', () => {
  it('crea el catálogo: admin, 3 líneas, los paraderos del catálogo, 10 vehículos, conductores y turnos de hoy', async () => {
    const [counts] = await sequelize.query(`
      SELECT
        (SELECT COUNT(*) FROM users WHERE role = 'ADMIN') AS admins,
        (SELECT COUNT(*) FROM lines) AS lines,
        (SELECT COUNT(*) FROM routes) AS routes,
        (SELECT COUNT(*) FROM stops) AS stops,
        (SELECT COUNT(*) FROM vehicles) AS vehicles,
        (SELECT COUNT(*) FROM drivers) AS drivers,
        (SELECT COUNT(*) FROM shifts) AS shifts,
        (SELECT COUNT(*) FROM trips WHERE status = 'IN_PROGRESS') AS trips_en_curso
    `);
    // PostgreSQL devuelve COUNT(*) como texto (bigint); SQLite, como número.
    const numbers = Object.fromEntries(Object.entries(counts[0]).map(([k, v]) => [k, Number(v)]));
    expect(numbers).toMatchObject({
      admins: 1,
      lines: 3,
      routes: 6,
      stops: STOP_CATALOG.length,
      vehicles: 10,
      drivers: 3,
      shifts: 3,
      trips_en_curso: 3,
    });

    const loginDriver = await agent()
      .post('/api/v1/auth/login')
      .send({ identifier: 'carolina.rojas@voybus.cl', password: process.env.ADMIN_SEED_PASSWORD });
    expect(loginDriver.status).toBe(200);
    expect(loginDriver.body.user.role).toBe('DRIVER');
  });
});

describe('consulta de líneas (RED-01, C34)', () => {
  it('lista las líneas con inicio, término y estado «en horario»', async () => {
    const response = await agent().get('/api/v1/lines').expect(200);
    expect(response.body).toHaveLength(3);
    const codes = response.body.map((line) => line.code);
    expect(codes).toEqual([...codes].sort());

    const line101 = response.body.find((line) => line.code === '101');
    expect(line101.status).toBe('ACTIVE');
    expect(line101.inServiceNow).toBeTypeOf('boolean');
    expect(line101.endpoints.start.code).toBe('P01');
    expect(line101.endpoints.end.code).toBe('P06');
    expect(line101.color).toMatch(/^#/);
  });

  it('cada línea del listado trae sus recorridos mínimos, iguales a los del detalle', async () => {
    const response = await agent().get('/api/v1/lines').expect(200);
    for (const line of response.body) {
      expect(Array.isArray(line.routes)).toBe(true);
      for (const route of line.routes) {
        expect(Object.keys(route).sort()).toEqual([
          'direction',
          'geometryStatus',
          'id',
          'isActive',
        ]);
      }
    }

    const line101 = response.body.find((line) => line.code === '101');
    const directions = line101.routes.map((route) => route.direction).sort();
    expect(directions).toEqual(['INBOUND', 'OUTBOUND']);

    const detail = await agent().get(`/api/v1/lines/${line101.id}`).expect(200);
    const byDirection = (a, b) => a.direction.localeCompare(b.direction);
    const fromDetail = detail.body.routes.map(({ id, direction }) => ({ id, direction }));
    const fromList = line101.routes.map(({ id, direction }) => ({ id, direction }));
    expect(fromList.sort(byDirection)).toEqual(fromDetail.sort(byDirection));
  });

  it('oculta las líneas desactivadas del listado (RED-01)', async () => {
    await Line.create({
      code: '999',
      name: 'Línea desactivada',
      color: '#000000',
      status: 'INACTIVE',
      searchText: '999 linea desactivada',
    });
    const response = await agent().get('/api/v1/lines').expect(200);
    expect(response.body.map((line) => line.code)).not.toContain('999');
  });

  it('detalla una línea con recorridos, horarios y paraderos ordenados', async () => {
    const lines = await agent().get('/api/v1/lines').expect(200);
    const detail = await agent().get(`/api/v1/lines/${lines.body[0].id}`).expect(200);
    expect(detail.body.routes).toHaveLength(2);
    const directions = detail.body.routes.map((route) => route.direction).sort();
    expect(directions).toEqual(['INBOUND', 'OUTBOUND']);

    const outbound = detail.body.routes.find((route) => route.direction === 'OUTBOUND');
    expect(outbound.schedules).toHaveLength(7);
    expect(outbound.schedules.map((schedule) => schedule.dayOfWeek).sort()).toEqual([
      0, 1, 2, 3, 4, 5, 6,
    ]);
    const monday = outbound.schedules.find((schedule) => schedule.dayOfWeek === 1);
    expect(monday).toMatchObject({ startTime: '06:30', endTime: '22:30' });
    expect(outbound.stops).toHaveLength(6);
    expect(outbound.stops.map((entry) => entry.stopOrder)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(outbound.geometryStatus).toBe('READY');

    await agent().get('/api/v1/lines/999999').expect(404);
  });

  it('marca «en horario» con la hora de Chile (C34)', async () => {
    const local = DateTime.now().setZone(BUSINESS_TIMEZONE);

    const line = await Line.create({
      code: '777',
      name: 'Línea horario',
      color: '#111111',
      searchText: '777 linea horario',
    });
    const route = await Route.create({ lineId: line.id, direction: 'OUTBOUND' });
    await RouteSchedule.create({
      routeId: route.id,
      dayOfWeek: local.weekday % 7,
      startTime: '00:00',
      endTime: '23:59',
    });

    const response = await agent().get('/api/v1/lines').expect(200);
    const found = response.body.find((entry) => entry.code === '777');
    expect(found.inServiceNow).toBe(true);
  });
});

describe('consulta de paraderos (RED-02, C39, C40)', () => {
  it('lista paraderos activos y filtra por bbox del área visible', async () => {
    const all = await agent().get('/api/v1/stops').expect(200);
    expect(all.body).toHaveLength(STOP_CATALOG.length);

    const bbox = '-70.400,-23.655,-70.390,-23.640'; // sector norte
    const filtered = await agent().get(`/api/v1/stops?bbox=${bbox}`).expect(200);
    expect(filtered.body.length).toBeGreaterThan(0);
    expect(filtered.body.length).toBeLessThan(all.body.length);
    for (const stop of filtered.body) {
      expect(stop.latitude).toBeGreaterThan(-23.655);
      expect(stop.latitude).toBeLessThan(-23.64);
      expect(stop.longitude).toBeGreaterThan(-70.4);
      expect(stop.longitude).toBeLessThan(-70.39);
    }
  });

  it('filtra por cercanía a un punto con distancia (C39) y no guarda la ubicación', async () => {
    const response = await agent()
      .get('/api/v1/stops?near=-23.6465,-70.395&radiusM=600')
      .expect(200);
    expect(response.body.length).toBeGreaterThan(0);
    expect(response.body[0].distanceM).toBeLessThanOrEqual(600);
    const distances = response.body.map((stop) => stop.distanceM);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
  });

  it('filtra el listado por texto sin distinguir mayúsculas ni tildes (C38)', async () => {
    // Plaza de Armas es P03; «Mall Plaza» también contiene «plaza», por eso se busca «armas».
    for (const q of ['ARMAS', 'plaza de ARMAS', 'p03']) {
      const response = await agent().get('/api/v1/stops').query({ q }).expect(200);
      expect(response.body.map((stop) => stop.code)).toEqual(['P03']);
    }
    const accented = await agent().get('/api/v1/stops').query({ q: 'CATEDRÁL' }).expect(200);
    expect(accented.body.map((stop) => stop.code)).toEqual(['P04']);
  });

  it('oculta los paraderos desactivados del listado y de la búsqueda (C40)', async () => {
    const stop = await Stop.findOne({ where: { code: 'P10' } });
    stop.isActive = false;
    await stop.save();

    const list = await agent().get('/api/v1/stops').expect(200);
    expect(list.body.map((entry) => entry.code)).not.toContain('P10');
    const search = await agent().get('/api/v1/search?q=ex%20isla').expect(200);
    expect(search.body.stops.map((entry) => entry.code)).not.toContain('P10');
  });

  it('detalla un paradero con las líneas que pasan y sus sentidos (RED-02)', async () => {
    const stop = await Stop.findOne({ where: { code: 'P05' } });
    const detail = await agent().get(`/api/v1/stops/${stop.id}`).expect(200);
    const lineCodes = [...new Set(detail.body.lines.map((line) => line.code))];
    expect(lineCodes.sort()).toEqual(['101', '102', '103']);
    for (const line of detail.body.lines) {
      expect(line.direction).toMatch(/^(OUTBOUND|INBOUND)$/);
    }
    await agent().get('/api/v1/stops/999999').expect(404);
  });
});

describe('búsqueda (C38)', () => {
  it('busca líneas y paraderos por código o nombre sin distinguir mayúsculas ni tildes', async () => {
    const response = await agent().get('/api/v1/search?q=linea%2010').expect(200);
    expect(response.body.lines.map((line) => line.code)).toContain('101');

    const stops = await agent().get('/api/v1/search?q=plaza').expect(200);
    expect(stops.body.stops.map((stop) => stop.code)).toContain('P03');

    const code = await agent().get('/api/v1/search?q=p01').expect(200);
    expect(code.body.stops.map((stop) => stop.code)).toContain('P01');
  });

  it('exige al menos 2 caracteres', async () => {
    await agent().get('/api/v1/search?q=a').expect(400);
  });
});

describe('suspensión y reactivación de líneas (C37)', () => {
  it('exige rol de administrador', async () => {
    await agent()
      .post('/api/v1/admin/lines/1/suspend')
      .send({ reason: 'Mantenimiento' })
      .expect(401);
  });

  it('suspende con motivo y fecha estimada, y reactiva limpiando ambos', async () => {
    const lines = await agent().get('/api/v1/lines').expect(200);
    const line = lines.body.find((entry) => entry.code === '102');

    const suspended = await agent()
      .post(`/api/v1/admin/lines/${line.id}/suspend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Corte de calle por obras', expectedResumeAt: '2026-10-20T12:00:00-03:00' })
      .expect(200);
    expect(suspended.body.status).toBe('SUSPENDED');
    expect(suspended.body.statusReason).toBe('Corte de calle por obras');
    expect(suspended.body.expectedResumeAt).toBeTruthy();

    // Sigue visible en el listado con su aviso (RED-01).
    const list = await agent().get('/api/v1/lines').expect(200);
    const listed = list.body.find((entry) => entry.id === line.id);
    expect(listed.status).toBe('SUSPENDED');
    expect(listed.statusReason).toBe('Corte de calle por obras');

    // Suspender de nuevo: conflicto.
    await agent()
      .post(`/api/v1/admin/lines/${line.id}/suspend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Otra vez' })
      .expect(409);

    const reactivated = await agent()
      .post(`/api/v1/admin/lines/${line.id}/reactivate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(reactivated.body.status).toBe('ACTIVE');
    expect(reactivated.body.statusReason).toBeNull();
    expect(reactivated.body.expectedResumeAt).toBeNull();

    // Reactivar sin suspensión previa: conflicto.
    await agent()
      .post(`/api/v1/admin/lines/${line.id}/reactivate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);
  });
});

describe('trazado del recorrido (C35)', () => {
  it('sin ORS_API_KEY responde 503 y la geometría queda PENDING', async () => {
    const route = await Route.findOne();
    await route.update({
      geometry: null,
      distanceM: null,
      estimatedDurationS: null,
      geometryStatus: 'PENDING',
    });
    const response = await agent()
      .post(`/api/v1/admin/routes/${route.id}/recalculate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(503);
    expect(response.body.error.code).toBe('ORS_NOT_CONFIGURED');

    await route.reload();
    expect(route.geometryStatus).toBe('PENDING');
  });

  it('calcula y guarda geometría, distancia y duración con el proveedor', async () => {
    const mockFetch = async () => ({
      ok: true,
      json: async () => ({
        features: [
          {
            geometry: {
              type: 'LineString',
              coordinates: [
                [-70.39, -23.64],
                [-70.4, -23.65],
              ],
            },
            properties: { summary: { distance: 2450.7, duration: 512.4 } },
          },
        ],
      }),
    });
    setRoutingProvider(new RoutingProvider({ apiKey: 'clave-de-prueba', fetchImpl: mockFetch }));

    const line101 = await Line.findOne({ where: { code: '101' } });
    const route = await Route.findOne({
      where: { lineId: line101.id, direction: 'OUTBOUND' },
    });
    expect(route).not.toBeNull();
    await route.update({
      geometry: null,
      distanceM: null,
      estimatedDurationS: null,
      geometryStatus: 'PENDING',
    });
    const response = await agent()
      .post(`/api/v1/admin/routes/${route.id}/recalculate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(response.body.geometryStatus).toBe('READY');
    expect(response.body.distanceM).toBe(2451);
    expect(response.body.estimatedDurationS).toBe(512);
    expect(response.body.geometry.type).toBe('LineString');
  });

  it('si el proveedor falla, el recorrido queda FAILED para no usarse', async () => {
    const mockFetch = async () => ({ ok: false, status: 500, json: async () => ({}) });
    setRoutingProvider(new RoutingProvider({ apiKey: 'clave-de-prueba', fetchImpl: mockFetch }));

    const route = await Route.findOne({ where: { geometryStatus: 'READY' } });
    const response = await agent()
      .post(`/api/v1/admin/routes/${route.id}/recalculate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(502);
    expect(response.body.error.code).toBe('ROUTING_FAILED');

    await route.reload();
    expect(route.geometryStatus).toBe('FAILED');
  });

  it('exige al menos 2 paraderos para calcular', async () => {
    const line = await Line.create({
      code: '555',
      name: 'Línea vacía',
      color: '#222222',
      searchText: '555 vacia',
    });
    const route = await Route.create({ lineId: line.id, direction: 'OUTBOUND' });
    await agent()
      .post(`/api/v1/admin/routes/${route.id}/recalculate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);
  });
});

describe('lecturas públicas de la red sin geometría (auditoría: GET /lines)', () => {
  // Trazado de 3000 puntos: unos 100 kB serializados, mucho más que cualquier otro campo.
  const bigGeometry = {
    type: 'LineString',
    coordinates: Array.from({ length: 3000 }, (_, i) => [-70.4 + i * 1e-5, -23.65 + i * 1e-5]),
  };
  let original;

  beforeAll(async () => {
    original = await Route.scope('withGeometry').findAll({ attributes: ['id', 'geometry'] });
    await Route.update({ geometry: bigGeometry }, { where: {} });
  });

  afterAll(async () => {
    for (const route of original) {
      await Route.update({ geometry: route.geometry }, { where: { id: route.id } });
    }
  });

  // Mayor texto JSON que se parseó mientras corría la lectura.
  async function largestParsedJson(read) {
    const spy = vi.spyOn(JSON, 'parse');
    try {
      await read();
      return Math.max(
        0,
        ...spy.mock.calls.map(([text]) => (typeof text === 'string' ? text.length : 0)),
      );
    } finally {
      spy.mockRestore();
    }
  }

  it('el listado de líneas y el detalle de un paradero no traen la geometría de los recorridos', async () => {
    const stop = await Stop.findOne({ where: { code: 'P05' } });
    const list = await largestParsedJson(() => agent().get('/api/v1/lines').expect(200));
    const detail = await largestParsedJson(() =>
      agent().get(`/api/v1/stops/${stop.id}`).expect(200),
    );
    expect(list).toBeLessThan(10_000);
    expect(detail).toBeLessThan(10_000);
  });

  it('el detalle de una línea sigue entregando la geometría de cada recorrido', async () => {
    const line = await Line.findOne({ where: { code: '101' } });
    const response = await agent().get(`/api/v1/lines/${line.id}`).expect(200);
    expect(response.body.routes.length).toBeGreaterThan(0);
    for (const route of response.body.routes) {
      expect(route.geometry.coordinates).toHaveLength(3000);
      expect(route.stops.length).toBeGreaterThan(1);
      expect(route.schedules.length).toBeGreaterThan(0);
    }
  });

  it('limita las lecturas públicas por IP (429 tras el tope)', async () => {
    for (let i = 0; i < NETWORK_RATE_LIMIT.MAX_REQUESTS; i += 1) {
      await agent().get('/api/v1/stops/999999').expect(404);
    }
    const blocked = await agent().get('/api/v1/stops/999999').expect(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    await agent().get('/api/v1/lines').expect(429);
  });
});

describe('lecturas del catálogo para el admin (ADM-01)', () => {
  it('incluye las líneas desactivadas y su detalle, que la consulta pública oculta', async () => {
    const line = await Line.create({
      code: '998',
      name: 'Línea dada de baja',
      color: '#123456',
      status: 'INACTIVE',
      searchText: '998 linea dada de baja',
    });
    const auth = { Authorization: `Bearer ${adminToken}` };

    const list = await agent().get('/api/v1/admin/lines').set(auth).expect(200);
    expect(list.body.find((entry) => entry.id === line.id)?.status).toBe('INACTIVE');
    const detail = await agent().get(`/api/v1/admin/lines/${line.id}`).set(auth).expect(200);
    expect(detail.body).toMatchObject({ id: line.id, status: 'INACTIVE', routes: [] });

    const publicList = await agent().get('/api/v1/lines').expect(200);
    expect(publicList.body.map((entry) => entry.id)).not.toContain(line.id);
    await agent().get(`/api/v1/lines/${line.id}`).expect(404);
  });

  it('incluye los paraderos desactivados con isActive', async () => {
    const stop = await Stop.create({
      code: 'P98',
      name: 'Paradero retirado',
      latitude: -23.65,
      longitude: -70.4,
      isActive: false,
      searchText: 'p98 paradero retirado',
    });
    const list = await agent()
      .get('/api/v1/admin/stops')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(list.body.find((entry) => entry.id === stop.id)?.isActive).toBe(false);
    expect(list.body.every((entry) => typeof entry.isActive === 'boolean')).toBe(true);

    const publicList = await agent().get('/api/v1/stops').expect(200);
    expect(publicList.body.map((entry) => entry.id)).not.toContain(stop.id);
    expect(publicList.body[0]).not.toHaveProperty('isActive');
  });

  it('exige sesión de administrador', async () => {
    await agent().get('/api/v1/admin/lines').expect(401);
    const driver = await agent()
      .post('/api/v1/auth/login')
      .send({ identifier: 'carolina.rojas@voybus.cl', password: process.env.ADMIN_SEED_PASSWORD });
    expect(driver.status).toBe(200);
    for (const path of ['/api/v1/admin/lines', '/api/v1/admin/lines/1', '/api/v1/admin/stops']) {
      await agent().get(path).set('Authorization', `Bearer ${driver.body.token}`).expect(403);
    }
  });
});

describe('eliminar lo que sigue en uso (C69)', () => {
  it('una línea sin recorridos que alguien tiene en favoritos responde 409 IN_USE', async () => {
    const line = await Line.create({
      code: '997',
      name: 'Línea favorita',
      color: '#654321',
      searchText: '997 linea favorita',
    });
    const driver = await agent()
      .post('/api/v1/auth/login')
      .send({ identifier: 'carolina.rojas@voybus.cl', password: process.env.ADMIN_SEED_PASSWORD });
    await FavoriteLine.create({ userId: driver.body.user.id, lineId: line.id });

    const response = await agent()
      .delete(`/api/v1/admin/lines/${line.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);
    expect(response.body.error.code).toBe('IN_USE');
    expect(await Line.findByPk(line.id)).not.toBeNull();
  });

  it('un paradero sin recorridos que alguien tiene en favoritos responde 409 IN_USE', async () => {
    const stop = await Stop.create({
      code: 'P97',
      name: 'Paradero favorito',
      latitude: -23.66,
      longitude: -70.41,
      searchText: 'p97 paradero favorito',
    });
    const driver = await agent()
      .post('/api/v1/auth/login')
      .send({ identifier: 'carolina.rojas@voybus.cl', password: process.env.ADMIN_SEED_PASSWORD });
    await FavoriteStop.create({ userId: driver.body.user.id, stopId: stop.id });

    const response = await agent()
      .delete(`/api/v1/admin/stops/${stop.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);
    expect(response.body.error.code).toBe('IN_USE');
    expect(await Stop.findByPk(stop.id)).not.toBeNull();
  });
});
