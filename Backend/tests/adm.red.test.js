import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import http from 'node:http';
import { io as ioClient } from 'socket.io-client';
import { sequelize, applySqlitePragmas } from '../src/db/connection.js';
import { createMigrator, createSeeder } from '../src/db/migrator.js';
import { createApp } from '../src/app.js';
import { attachRealtime } from '../src/realtime/index.js';
import {
  Notification,
  Route,
  RouteStop,
  Shift,
  Stop,
  Trip,
  User,
  Vehicle,
} from '../src/db/models/index.js';
import {
  createLine,
  createRoute,
  deactivateLine,
  deactivateRoute,
  deleteLine,
  updateLine,
  updateRoute,
} from '../src/modules/adm/network.service.js';
import { createStop, updateStop } from '../src/modules/adm/stops.service.js';
import { search } from '../src/modules/red/search.service.js';

// Regresiones de la gestión de red (ADM-01) de la Fase 6: cancelación de
// viajes futuros, texto de búsqueda, caché de líneas del tiempo real y
// atomicidad de la edición de recorridos.

const app = createApp();
const admin = { id: 1 };
const MIN = 60000;
const schedules = [{ dayOfWeek: 1, startTime: '07:00', endTime: '22:00' }];
const tomorrowAt = (hour, minute = 0) => {
  const date = new Date(Date.now() + 24 * 60 * MIN);
  date.setHours(hour, minute, 0, 0);
  return date;
};

let drivers;
let vehicles;
let stops;
let httpServer;
let socketUrl;
const sockets = [];
let codeCounter = 0;
const nextCode = () => `R${(codeCounter += 1)}`;

beforeAll(async () => {
  await applySqlitePragmas(sequelize);
  await createMigrator(sequelize).up();
  await createSeeder(sequelize).up();
  drivers = {
    ana: await User.findOne({ where: { email: 'ana.fuentes@voybus.cl' } }),
    pedro: await User.findOne({ where: { email: 'pedro.soto@voybus.cl' } }),
  };
  vehicles = await Vehicle.findAll({ order: [['identifier', 'ASC']] });
  stops = await Stop.findAll({ limit: 4, order: [['id', 'ASC']] });

  httpServer = http.createServer(app);
  attachRealtime(httpServer);
  await new Promise((resolve) => httpServer.listen(0, resolve));
  socketUrl = `http://127.0.0.1:${httpServer.address().port}`;
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  for (const socket of sockets) socket.close();
  await new Promise((resolve) => httpServer.close(resolve));
  await sequelize.close();
});

async function lineWithRoute() {
  const line = await createLine({ code: nextCode(), name: 'Línea de red', color: '#112233' });
  const route = await createRoute(
    {
      lineId: line.id,
      direction: 'OUTBOUND',
      stops: stops.slice(0, 3).map((stop) => ({ stopId: stop.id })),
      schedules,
    },
    admin,
  );
  return { line, route };
}

async function scheduledTrip(routeId, driver, vehicle, hour) {
  const shift = await Shift.create({
    driverId: driver.id,
    vehicleId: vehicle.id,
    createdBy: admin.id,
    scheduledStart: tomorrowAt(hour),
    scheduledEnd: tomorrowAt(hour + 1),
    status: 'SCHEDULED',
  });
  return Trip.create({
    shiftId: shift.id,
    routeId,
    sequence: 1,
    scheduledStart: tomorrowAt(hour, 10),
    status: 'SCHEDULED',
  });
}

describe('desactivar con force cancela solo los viajes que siguen programados (C66)', () => {
  it.each([
    [
      'línea',
      async ({ line }) => deactivateLine(line.id, { force: true }, admin),
      (ctx) => ctx.line.id,
    ],
    [
      'recorrido',
      async ({ route }) => deactivateRoute(route.id, { force: true }, admin),
      (ctx) => ctx.line.id,
    ],
  ])(
    '%s: un viaje que inició tras la lectura sigue en curso y no se avisa',
    async (_name, deactivate) => {
      const ctx = await lineWithRoute();
      const cancelled = await scheduledTrip(ctx.route.id, drivers.ana, vehicles[3], 2);
      const started = await scheduledTrip(ctx.route.id, drivers.pedro, vehicles[4], 4);

      const original = sequelize.transaction.bind(sequelize);
      vi.spyOn(sequelize, 'transaction').mockImplementationOnce(async (...args) => {
        await Trip.update(
          { status: 'IN_PROGRESS', actualStart: new Date() },
          { where: { id: started.id } },
        );
        return original(...args);
      });

      await deactivate(ctx);

      expect(await Trip.findByPk(cancelled.id)).toMatchObject({
        status: 'CANCELLED',
        cancelReason: 'FORCED_DEACTIVATION',
      });
      expect((await Trip.findByPk(started.id)).status).toBe('IN_PROGRESS');
      const notified = await Notification.findAll({
        where: { type: 'ASSIGNMENT_CHANGED', relatedType: 'line', relatedId: ctx.line.id },
      });
      expect(notified.map((notice) => notice.userId)).toEqual([drivers.ana.id]);
    },
  );
});

describe('búsqueda tras renombrar (C38)', () => {
  it('encuentra una línea por su nombre nuevo', async () => {
    const line = await createLine({ code: nextCode(), name: 'Nombre viejo', color: '#112233' });
    await updateLine(line.id, { name: 'Costanera Austral' });
    const found = await search('costanera austral');
    expect(found.lines.map((item) => item.id)).toContain(line.id);
    expect((await search('nombre viejo')).lines.map((item) => item.id)).not.toContain(line.id);
  });

  it('encuentra un paradero por su nombre nuevo', async () => {
    const stop = await createStop({
      code: nextCode(),
      name: 'Plaza vieja',
      latitude: -23.65,
      longitude: -70.4,
    });
    await updateStop(stop.id, { name: 'Ñuñoa Poniente' });
    const found = await search('nunoa poniente');
    expect(found.stops.map((item) => item.id)).toContain(stop.id);
    expect((await search('plaza vieja')).stops.map((item) => item.id)).not.toContain(stop.id);
  });
});

describe('línea eliminada en el tiempo real', () => {
  it('no se puede suscribir a una línea borrada mientras dure la caché', async () => {
    const connect = async () => {
      const guest = await request(app).post('/api/v1/guest/sessions').expect(201);
      const socket = ioClient(socketUrl, {
        auth: { token: guest.body.token },
        reconnection: false,
      });
      sockets.push(socket);
      await new Promise((resolve, reject) => {
        socket.on('connect', resolve);
        socket.on('connect_error', reject);
      });
      return socket;
    };
    const subscribe = (socket, lineId) =>
      new Promise((resolve) => socket.emit('line:subscribe', { lineId }, resolve));

    const line = await createLine({ code: nextCode(), name: 'Efímera', color: '#112233' });
    expect(await subscribe(await connect(), line.id)).toEqual({ ok: true });

    await deleteLine(line.id);

    expect(await subscribe(await connect(), line.id)).toEqual({ ok: false });
  });
});

describe('editar paraderos de un recorrido es atómico (C65)', () => {
  it('si falla el reinicio de la geometría, los paraderos quedan como estaban', async () => {
    const { route } = await lineWithRoute();
    const geometry = {
      type: 'LineString',
      coordinates: [
        [-70.4, -23.65],
        [-70.41, -23.66],
      ],
    };
    await Route.update(
      { geometry, geometryStatus: 'READY', distanceM: 1500 },
      { where: { id: route.id } },
    );
    const before = (
      await RouteStop.findAll({ where: { routeId: route.id }, order: [['stopOrder', 'ASC']] })
    ).map((routeStop) => routeStop.stopId);

    vi.spyOn(Route, 'update').mockRejectedValueOnce(new Error('falla inyectada'));
    await expect(
      updateRoute(route.id, { stops: stops.map((stop) => ({ stopId: stop.id })) }, admin),
    ).rejects.toThrow('falla inyectada');

    const after = (
      await RouteStop.findAll({ where: { routeId: route.id }, order: [['stopOrder', 'ASC']] })
    ).map((routeStop) => routeStop.stopId);
    expect(after).toEqual(before);
    expect((await Route.scope('withGeometry').findByPk(route.id)).geometryStatus).toBe('READY');
  });
});
