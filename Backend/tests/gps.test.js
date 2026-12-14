import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import http from 'node:http';
import { Op } from 'sequelize';
import { io as ioClient } from 'socket.io-client';
import { sequelize, applySqlitePragmas } from '../src/db/connection.js';
import { createMigrator, createSeeder } from '../src/db/migrator.js';
import { createApp } from '../src/app.js';
import { attachRealtime } from '../src/realtime/index.js';
import { clearRateLimits } from '../src/shared/rateLimit.js';
import {
  Driver,
  Line,
  Notification,
  OperationSettings,
  Route,
  RouteStop,
  Shift,
  Stop,
  Trip,
  TripStop,
} from '../src/db/models/index.js';
import { GPS_CLOCK_SKEW_SECONDS } from '../src/config/constants.js';
import { detectLostLocation } from '../src/modules/ntf/jobs.service.js';
import { env } from '../src/config/env.js';

// Suite de tiempo real y GPS (C79, C03, C51, C05, C44): lotes de posiciones
// del conductor con viaje en curso, descarte por precisión, detección de
// paraderos superados o sin registro, difusión Socket.IO por salas y estado
// actual por REST (RED-03*, ADM-04).

const app = createApp();
const agent = () => request(app);

// Lejos del corredor de paraderos del seed: nunca dispara detección.
const AWAY = { latitude: -23.62, longitude: -70.38 };

let adminToken;
let driverToken; // Carolina Rojas (primer viaje del seed)
let driverTrip; // su viaje en curso
let driverStops; // paraderos ordenados de su recorrido
let lineId; // línea de ese recorrido

let httpServer;
let socketUrl;
let guestToken;

async function login(identifier) {
  const response = await agent()
    .post('/api/v1/auth/login')
    .send({ identifier, password: process.env.ADMIN_SEED_PASSWORD });
  expect(response.status).toBe(200);
  return response.body.token;
}

function postLocations(tripId, token, locations) {
  return agent()
    .post(`/api/v1/driver/trips/${tripId}/locations`)
    .set('Authorization', `Bearer ${token}`)
    .send({ locations });
}

// Dos lecturas a ~5 s, desde `from` hasta `to`.
function pair(from, to, baseTime = Date.now()) {
  return [
    { ...from, accuracyM: 5, recordedAt: new Date(baseTime).toISOString() },
    { ...to, accuracyM: 5, recordedAt: new Date(baseTime + 5000).toISOString() },
  ];
}

// Punto a una fracción t del tramo entre dos coordenadas.
function along(from, to, t) {
  return {
    latitude: from.latitude + (to.latitude - from.latitude) * t,
    longitude: from.longitude + (to.longitude - from.longitude) * t,
  };
}

function waitForEvent(socket, event, predicate, ms = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout esperando ${event}`)), ms);
    socket.on(event, (payload) => {
      if (!predicate || predicate(payload)) {
        clearTimeout(timer);
        resolve(payload);
      }
    });
  });
}

beforeAll(async () => {
  await applySqlitePragmas(sequelize);
  await createMigrator(sequelize).up();
  await createSeeder(sequelize).up();

  adminToken = await login(env.ADMIN_SEED_EMAIL);
  driverToken = await login('carolina.rojas@voybus.cl');

  driverTrip = await Trip.findOne({
    include: [{ model: Shift, required: true, include: [{ model: Driver, required: true }] }],
    order: [['id', 'ASC']],
  });
  lineId = (await driverTrip.getRoute()).lineId;
  driverStops = await RouteStop.findAll({
    where: { routeId: driverTrip.routeId },
    order: [['stopOrder', 'ASC']],
    include: [{ model: Stop, required: true }],
  });

  const guest = await agent().post('/api/v1/guest/sessions').expect(201);
  guestToken = guest.body.token;

  // Servidor real con Socket.IO para probar salas y difusión.
  httpServer = http.createServer(app);
  attachRealtime(httpServer);
  await new Promise((resolve) => httpServer.listen(0, resolve));
  socketUrl = `http://localhost:${httpServer.address().port}`;
});

beforeEach(() => {
  clearRateLimits();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await new Promise((resolve) => httpServer.close(resolve));
  await sequelize.close();
});

describe('lotes de GPS del conductor (C79, C54)', () => {
  it('rechaza el lote si el viaje no está en curso (409)', async () => {
    const scheduled = await Trip.create({
      shiftId: driverTrip.shiftId,
      routeId: driverTrip.routeId,
      sequence: 2,
      scheduledStart: new Date(Date.now() + 60 * 60 * 1000),
      status: 'SCHEDULED',
    });
    const response = await postLocations(scheduled.id, driverToken, [
      { latitude: AWAY.latitude, longitude: AWAY.longitude, recordedAt: new Date().toISOString() },
    ]);
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('TRIP_NOT_IN_PROGRESS');
  });

  it('rechaza el lote si el viaje se termina entre la lectura inicial y la transacción (409)', async () => {
    const fresh = await Trip.create({
      shiftId: driverTrip.shiftId,
      routeId: driverTrip.routeId,
      sequence: 9,
      scheduledStart: new Date(),
      actualStart: new Date(),
      status: 'IN_PROGRESS',
    });
    await postLocations(fresh.id, driverToken, pair(AWAY, AWAY)).expect(200);

    const lastStop = driverStops[driverStops.length - 1].Stop;
    const terminal = { latitude: lastStop.latitude, longitude: lastStop.longitude };
    const originalTx = sequelize.transaction;
    vi.spyOn(sequelize, 'transaction').mockImplementationOnce(async (...args) => {
      await fresh.update({ status: 'FINISHED', actualEnd: new Date() });
      return originalTx.apply(sequelize, args);
    });

    const response = await postLocations(fresh.id, driverToken, pair(terminal, terminal));
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('TRIP_NOT_IN_PROGRESS');

    const rows = await TripStop.findAll({ where: { tripId: fresh.id } });
    expect(rows).toHaveLength(driverStops.length);
    expect(rows.every((row) => row.passStatus === 'PENDING')).toBe(true);
    expect((await Trip.findByPk(fresh.id)).arrivedTerminalAt).toBeNull();
  });

  it('devuelve 404 para un viaje inexistente o de otro conductor', async () => {
    const missing = await postLocations(999999, driverToken, [
      { ...AWAY, recordedAt: new Date().toISOString() },
    ]);
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('TRIP_NOT_FOUND');

    const foreignTrip = await Trip.findOne({
      where: { id: { [Op.ne]: driverTrip.id }, status: 'IN_PROGRESS' },
      include: [{ model: Shift, required: true }],
      order: [['id', 'ASC']],
    });
    const foreign = await postLocations(foreignTrip.id, driverToken, [
      { ...AWAY, recordedAt: new Date().toISOString() },
    ]);
    expect(foreign.status).toBe(404);
    expect(foreign.body.error.code).toBe('TRIP_NOT_FOUND');
  });

  it('exige rol de conductor (401 sin sesión, 403 con otro rol)', async () => {
    const anonymous = await agent()
      .post(`/api/v1/driver/trips/${driverTrip.id}/locations`)
      .send({ locations: [{ ...AWAY, recordedAt: new Date().toISOString() }] });
    expect(anonymous.status).toBe(401);

    const admin = await postLocations(driverTrip.id, adminToken, [
      { ...AWAY, recordedAt: new Date().toISOString() },
    ]);
    expect(admin.status).toBe(403);
  });

  it('valida el lote: vacío o con más de 100 posiciones (400)', async () => {
    const empty = await postLocations(driverTrip.id, driverToken, []);
    expect(empty.status).toBe(400);

    const tooMany = await postLocations(
      driverTrip.id,
      driverToken,
      Array.from({ length: 101 }, (_, i) => ({
        ...AWAY,
        recordedAt: new Date(Date.now() - i * 1000).toISOString(),
      })),
    );
    expect(tooMany.status).toBe(400);
  });

  it('guarda la última posición y reporta el resumen del lote', async () => {
    const before = await Trip.findByPk(driverTrip.id);
    const response = await postLocations(driverTrip.id, driverToken, pair(AWAY, AWAY));
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ received: 2, accepted: 2, discardedAccuracy: 0 });
    expect(response.body.lastPosition).toMatchObject({ latitude: AWAY.latitude });

    const trip = await Trip.findByPk(driverTrip.id);
    expect(trip.lastLatitude).toBeCloseTo(AWAY.latitude, 5);
    expect(trip.lastLocationAt.getTime()).toBeGreaterThanOrEqual(before.lastLocationAt.getTime());
  });

  it('varios lotes simultáneos del mismo viaje se procesan todos (las transacciones se encolan en SQLite)', async () => {
    const responses = await Promise.all(
      Array.from({ length: 12 }, (_, index) =>
        postLocations(driverTrip.id, driverToken, [
          { ...AWAY, accuracyM: 5, recordedAt: new Date(Date.now() - index * 1000).toISOString() },
        ]),
      ),
    );
    expect(responses.map((response) => response.status)).toEqual(Array(12).fill(200));
  });

  it('descarta las lecturas con precisión peor que 50 m (C03)', async () => {
    const before = await Trip.findByPk(driverTrip.id);
    const response = await postLocations(driverTrip.id, driverToken, [
      { ...AWAY, accuracyM: 80, recordedAt: new Date().toISOString() },
    ]);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ accepted: 0, discardedAccuracy: 1, lastPosition: null });

    const trip = await Trip.findByPk(driverTrip.id);
    expect(trip.lastLatitude).toBe(before.lastLatitude);
    expect(trip.lastLocationAt.getTime()).toBe(before.lastLocationAt.getTime());
  });
});

describe('lecturas con hora futura (C54, C85)', () => {
  const MINUTE_MS = 60 * 1000;
  const DAY_MS = 24 * 60 * MINUTE_MS;
  const inFuture = (ms) => new Date(Date.now() + ms).toISOString();
  const freshTrip = (sequence, extra = {}) =>
    Trip.create({
      shiftId: driverTrip.shiftId,
      routeId: driverTrip.routeId,
      sequence,
      scheduledStart: new Date(),
      actualStart: new Date(),
      status: 'IN_PROGRESS',
      ...extra,
    });
  const finish = (trip) => trip.update({ status: 'FINISHED', actualEnd: new Date() });

  it('descarta la lectura fechada más allá de la tolerancia del reloj y no mueve la última señal', async () => {
    const fresh = await freshTrip(5);
    const response = await postLocations(fresh.id, driverToken, [
      { ...AWAY, accuracyM: 5, recordedAt: inFuture(DAY_MS) },
    ]);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      received: 1,
      accepted: 0,
      discardedAccuracy: 0,
      discardedFuture: 1,
      lastPosition: null,
    });
    expect((await Trip.findByPk(fresh.id)).lastLocationAt).toBeNull();
    await finish(fresh);
  });

  it('acepta una hora algo adelantada dentro de la tolerancia y descarta solo la que se pasa', async () => {
    const fresh = await freshTrip(6);
    const inside = inFuture((GPS_CLOCK_SKEW_SECONDS / 2) * 1000);
    const outside = inFuture(GPS_CLOCK_SKEW_SECONDS * 2 * 1000);
    const response = await postLocations(fresh.id, driverToken, [
      { ...AWAY, accuracyM: 5, recordedAt: outside },
      { ...AWAY, accuracyM: 5, recordedAt: inside },
    ]);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ received: 2, accepted: 1, discardedFuture: 1 });
    expect(response.body.lastPosition.at).toBe(inside);
    await finish(fresh);
  });

  it('después de descartar una hora futura la posición sigue avanzando', async () => {
    const fresh = await freshTrip(7);
    await postLocations(fresh.id, driverToken, [
      { ...AWAY, accuracyM: 5, recordedAt: inFuture(DAY_MS) },
    ]);

    const moved = { latitude: AWAY.latitude + 0.001, longitude: AWAY.longitude };
    const next = await postLocations(fresh.id, driverToken, [
      { ...moved, accuracyM: 5, recordedAt: new Date().toISOString() },
    ]);
    expect(next.body).toMatchObject({ accepted: 1, discardedFuture: 0 });
    expect(next.body.lastPosition).toMatchObject({ latitude: moved.latitude });
    expect((await Trip.findByPk(fresh.id)).lastLatitude).toBeCloseTo(moved.latitude, 5);
    await finish(fresh);
  });

  it('no tapa el aviso de pérdida de GPS (C85)', async () => {
    const lastSeen = new Date(Date.now() - 10 * MINUTE_MS);
    const fresh = await freshTrip(8, {
      actualStart: lastSeen,
      lastLatitude: AWAY.latitude,
      lastLongitude: AWAY.longitude,
      lastLocationAt: lastSeen,
    });
    const response = await postLocations(fresh.id, driverToken, [
      { ...AWAY, accuracyM: 5, recordedAt: inFuture(DAY_MS) },
    ]);
    expect(response.body.discardedFuture).toBe(1);

    expect(await detectLostLocation(new Date())).toBeGreaterThan(0);
    const lostNotices = await Notification.count({
      where: { type: 'GPS_LOST', relatedType: 'trip', relatedId: fresh.id },
    });
    expect(lostNotices).toBe(1);
    await finish(fresh);
  });
});

describe('detección de paraderos (C03, C51)', () => {
  const coords = () =>
    driverStops.map((routeStop) => ({
      latitude: routeStop.Stop.latitude,
      longitude: routeStop.Stop.longitude,
    }));

  it('marca PASSED el paradero dentro del radio del tramo y UNREGISTERED los anteriores saltados', async () => {
    // Viaje nuevo del mismo conductor para recorrer el recorrido de punta a punta.
    const fresh = await Trip.create({
      shiftId: driverTrip.shiftId,
      routeId: driverTrip.routeId,
      sequence: 3,
      scheduledStart: new Date(),
      actualStart: new Date(),
      status: 'IN_PROGRESS',
    });
    const [s1, s2, s3] = coords();

    // Entre s1 y s2 (sin acercarse a s1 en 40 m) y luego un poco hacia s3:
    // s2 queda PASSED; s1, superado de largo, queda UNREGISTERED; s3 sigue PENDING.
    const mid = along(s1, s2, 0.5);
    const response = await postLocations(
      fresh.id,
      driverToken,
      pair(mid, s2).concat(pair(s2, along(s2, s3, 0.2))),
    );
    expect(response.status).toBe(200);
    expect(response.body.passed.map((hit) => hit.code)).toEqual([driverStops[1].Stop.code]);
    expect(response.body.unregistered.map((miss) => miss.code)).toEqual([driverStops[0].Stop.code]);

    const rows = await TripStop.findAll({
      where: { tripId: fresh.id },
      order: [['stopOrder', 'ASC']],
    });
    expect(rows.map((row) => row.passStatus)).toEqual([
      'UNREGISTERED',
      'PASSED',
      'PENDING',
      'PENDING',
      'PENDING',
      'PENDING',
    ]);
    expect(rows[1].passedAt).not.toBeNull();

    await fresh.update({ status: 'FINISHED', actualEnd: new Date() });
  });

  it('no detecta pasos en tramos separados por más de 30 s (C51)', async () => {
    const fresh = await Trip.create({
      shiftId: driverTrip.shiftId,
      routeId: driverTrip.routeId,
      sequence: 4,
      scheduledStart: new Date(),
      actualStart: new Date(),
      status: 'IN_PROGRESS',
    });
    const [s1, s2] = coords();
    const base = Date.now() - 60 * 1000;
    const response = await postLocations(fresh.id, driverToken, [
      { ...s1, accuracyM: 5, recordedAt: new Date(base).toISOString() },
      { ...s2, accuracyM: 5, recordedAt: new Date(base + 60 * 1000).toISOString() },
    ]);
    expect(response.status).toBe(200);
    expect(response.body.passed).toHaveLength(0);
    expect(response.body.unregistered).toHaveLength(0);

    const rows = await TripStop.findAll({ where: { tripId: fresh.id } });
    expect(rows.every((row) => row.passStatus === 'PENDING')).toBe(true);

    await fresh.update({ status: 'FINISHED', actualEnd: new Date() });
  });

  it('copia los paraderos del recorrido si el viaje todavía no los tiene', async () => {
    const rows = await TripStop.findAll({ where: { tripId: driverTrip.id } });
    expect(rows).toHaveLength(driverStops.length);
    expect(rows.map((row) => row.passStatus)).toEqual(Array(driverStops.length).fill('PENDING'));
  });
});

describe('lotes fuera de orden (auditoría)', () => {
  const coords = () =>
    driverStops.map((routeStop) => ({
      latitude: routeStop.Stop.latitude,
      longitude: routeStop.Stop.longitude,
    }));
  let sequence = 10;

  async function freshTrip() {
    sequence += 1;
    const trip = await Trip.create({
      shiftId: driverTrip.shiftId,
      routeId: driverTrip.routeId,
      sequence,
      scheduledStart: new Date(),
      actualStart: new Date(),
      status: 'IN_PROGRESS',
    });
    return trip;
  }
  const statusesOf = async (trip) =>
    (await TripStop.findAll({ where: { tripId: trip.id }, order: [['stopOrder', 'ASC']] })).map(
      (row) => row.passStatus,
    );

  // Dos lotes de un mismo recorrido: el viejo cubre los paraderos 1 y 2; el nuevo, el 3 y el 4.
  function batches() {
    const [c0, c1, c2, c3] = coords();
    const base = Date.now() - 120 * 1000;
    return {
      older: pair(c0, c1, base),
      newer: pair(c2, c3, base + 60 * 1000),
      newerAt: new Date(base + 65 * 1000),
    };
  }

  it('un lote atrasado que llega después de uno más nuevo deja los mismos paraderos que en orden', async () => {
    const inOrder = await freshTrip();
    const late = await freshTrip();
    const { older, newer } = batches();

    await postLocations(inOrder.id, driverToken, older).expect(200);
    await postLocations(inOrder.id, driverToken, newer).expect(200);

    await postLocations(late.id, driverToken, newer).expect(200);
    // Con el lote nuevo solo, los dos primeros paraderos quedaron saltados.
    expect((await statusesOf(late)).slice(0, 4)).toEqual([
      'UNREGISTERED',
      'UNREGISTERED',
      'PASSED',
      'PASSED',
    ]);
    const response = await postLocations(late.id, driverToken, older).expect(200);
    // El lote atrasado corrige lo que el nuevo marcó sin registro, sin volver a informarlo.
    expect(response.body.passed).toHaveLength(2);
    expect(response.body.unregistered).toHaveLength(0);

    expect(await statusesOf(late)).toEqual(await statusesOf(inOrder));
    expect((await statusesOf(late)).slice(0, 4)).toEqual(['PASSED', 'PASSED', 'PASSED', 'PASSED']);
    await inOrder.update({ status: 'FINISHED', actualEnd: new Date() });
    await late.update({ status: 'FINISHED', actualEnd: new Date() });
  });

  it('un paradero sin registro que el admin ya revisó no se corrige con un lote atrasado', async () => {
    const trip = await freshTrip();
    const { older, newer } = batches();
    await postLocations(trip.id, driverToken, newer).expect(200);
    const [first] = await TripStop.findAll({
      where: { tripId: trip.id },
      order: [['stopOrder', 'ASC']],
    });
    await first.update({ reviewedAt: new Date() });

    await postLocations(trip.id, driverToken, older).expect(200);
    expect((await statusesOf(trip)).slice(0, 4)).toEqual([
      'UNREGISTERED',
      'PASSED',
      'PASSED',
      'PASSED',
    ]);
    await trip.update({ status: 'FINISHED', actualEnd: new Date() });
  });

  it('lotes solapados no llevan la posición ni la hora de señal hacia atrás', async () => {
    const trip = await freshTrip();
    const { older, newer, newerAt } = batches();
    for (let attempt = 0; attempt < 8; attempt += 1) {
      await Trip.update(
        { lastLatitude: null, lastLongitude: null, lastLocationAt: null },
        { where: { id: trip.id } },
      );
      // El viejo y el nuevo llegan juntos: los dos leen el viaje sin posición.
      await Promise.all([
        postLocations(trip.id, driverToken, newer),
        postLocations(trip.id, driverToken, older),
      ]);
      const stored = await Trip.findByPk(trip.id);
      expect(stored.lastLocationAt.getTime()).toBe(newerAt.getTime());
    }
    await trip.update({ status: 'FINISHED', actualEnd: new Date() });
  });

  it('los dos primeros lotes simultáneos de un viaje aún sin paraderos copiados responden 200', async () => {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const trip = await freshTrip();
      const { older, newer } = batches();
      try {
        const responses = await Promise.all([
          postLocations(trip.id, driverToken, newer),
          postLocations(trip.id, driverToken, older),
        ]);
        expect(responses.map((response) => response.status)).toEqual([200, 200]);
      } finally {
        await trip.update({ status: 'FINISHED', actualEnd: new Date() });
      }
    }
  });
});

describe('estado actual por REST (RED-03*, ADM-04)', () => {
  it('lista los vehículos en servicio de una línea, con marca de señal stale', async () => {
    const line = await Line.findOne({ where: { id: lineId } });
    await Trip.update(
      { lastLatitude: AWAY.latitude, lastLongitude: AWAY.longitude, lastLocationAt: new Date() },
      { where: { id: driverTrip.id } },
    );

    const response = await agent()
      .get(`/api/v1/lines/${line.id}/live`)
      .set('Authorization', `Bearer ${guestToken}`)
      .expect(200);
    expect(response.body.line.id).toBe(line.id);
    const vehicle = response.body.vehicles.find((item) => item.tripId === driverTrip.id);
    expect(vehicle).toMatchObject({
      direction: 'OUTBOUND',
      stale: false,
      latitude: AWAY.latitude,
      line: { code: line.code },
    });
    expect(vehicle.vehicleIdentifier).toMatch(/^V\d{2}$/); // identificador interno (V01…V10)
  });

  it('oculta al público los vehículos con más de 10 min sin datos, pero el admin los ve como sin señal (C43)', async () => {
    await Trip.update(
      { lastLocationAt: new Date(Date.now() - 11 * 60 * 1000) },
      { where: { id: driverTrip.id } },
    );

    const publicView = await agent()
      .get(`/api/v1/lines/${lineId}/live`)
      .set('Authorization', `Bearer ${guestToken}`)
      .expect(200);
    expect(publicView.body.vehicles.find((item) => item.tripId === driverTrip.id)).toBeUndefined();

    const adminView = await agent()
      .get('/api/v1/admin/live')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const vehicle = adminView.body.items.find((item) => item.tripId === driverTrip.id);
    expect(vehicle.signalLost).toBe(true);
    expect(vehicle.stale).toBe(true);
    expect(vehicle.at).toBeTruthy(); // la hora de su última señal sigue disponible

    await Trip.update({ lastLocationAt: new Date() }, { where: { id: driverTrip.id } });
  });

  it('devuelve 404 para una línea inexistente', async () => {
    const response = await agent()
      .get('/api/v1/lines/999999/live')
      .set('Authorization', `Bearer ${guestToken}`);
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('LINE_NOT_FOUND');
  });

  it('marca stale la señal que supera stale_location_seconds (30 s)', async () => {
    await Trip.update(
      { lastLocationAt: new Date(Date.now() - 45 * 1000) },
      { where: { id: driverTrip.id } },
    );
    const response = await agent()
      .get(`/api/v1/lines/${lineId}/live`)
      .set('Authorization', `Bearer ${guestToken}`)
      .expect(200);
    const vehicle = response.body.vehicles.find((item) => item.tripId === driverTrip.id);
    expect(vehicle.stale).toBe(true);

    await Trip.update({ lastLocationAt: new Date() }, { where: { id: driverTrip.id } });
  });

  it('monitoreo global: solo el admin (ADM-04)', async () => {
    const denied = await agent()
      .get('/api/v1/admin/live')
      .set('Authorization', `Bearer ${guestToken}`);
    expect(denied.status).toBe(403);

    const response = await agent()
      .get('/api/v1/admin/live')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(response.body.total).toBeGreaterThanOrEqual(3); // los 3 viajes del seed
    const trip = response.body.items.find((item) => item.tripId === driverTrip.id);
    expect(trip.line).toMatchObject({ code: '101' });
  });
});

describe('lecturas en vivo sin geometría (auditoría: GET /lines)', () => {
  it('la posición en vivo de una línea y el monitoreo no parsean la geometría del recorrido', async () => {
    const bigGeometry = {
      type: 'LineString',
      coordinates: Array.from({ length: 3000 }, (_, i) => [-70.4 + i * 1e-5, -23.65 + i * 1e-5]),
    };
    const original = await Route.scope('withGeometry').findByPk(driverTrip.routeId);
    const originalGeometry = original.geometry;
    await Route.update({ geometry: bigGeometry }, { where: { id: driverTrip.routeId } });
    await Trip.update(
      {
        routeGeometry: bigGeometry,
        lastLatitude: AWAY.latitude,
        lastLongitude: AWAY.longitude,
        lastLocationAt: new Date(),
      },
      { where: { id: driverTrip.id } },
    );

    const spy = vi.spyOn(JSON, 'parse');
    try {
      const live = await agent()
        .get(`/api/v1/lines/${lineId}/live`)
        .set('Authorization', `Bearer ${guestToken}`)
        .expect(200);
      await agent()
        .get('/api/v1/admin/live')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      const largest = Math.max(
        0,
        ...spy.mock.calls.map(([text]) => (typeof text === 'string' ? text.length : 0)),
      );
      expect(largest).toBeLessThan(10_000);
      expect(live.body.vehicles.some((item) => item.tripId === driverTrip.id)).toBe(true);
    } finally {
      spy.mockRestore();
      await Route.update({ geometry: originalGeometry }, { where: { id: driverTrip.routeId } });
      await Trip.update({ routeGeometry: null }, { where: { id: driverTrip.id } });
    }
  });
});

describe('difusión Socket.IO (doc 2.2, C05)', () => {
  it('publica vehicle:position en las salas line, trip y admin', async () => {
    // La sala del viaje exige vinculación activa (VIA-03): el invitado se
    // vincula al vehículo del viaje antes de suscribirse.
    const link = await agent()
      .post('/api/v1/links')
      .set('Authorization', `Bearer ${guestToken}`)
      .send({ linkCode: 'VB-001', method: 'QR' });
    expect(link.status).toBe(201);

    const adminSocket = ioClient(socketUrl, { auth: { token: adminToken } });
    const guestSocket = ioClient(socketUrl, { auth: { token: guestToken } });
    await Promise.all([
      new Promise((resolve) => adminSocket.on('connect', resolve)),
      new Promise((resolve) => guestSocket.on('connect', resolve)),
    ]);
    guestSocket.emit('line:subscribe', { lineId });
    const ack = await new Promise((resolve) =>
      guestSocket.emit('trip:subscribe', { tripId: driverTrip.id }, resolve),
    );
    expect(ack).toEqual({ ok: true });

    const lineEvent = waitForEvent(
      guestSocket,
      'vehicle:position',
      (payload) => payload.tripId === driverTrip.id && payload.lineId === lineId,
    );
    const tripEvent = waitForEvent(
      guestSocket,
      'vehicle:position',
      (payload) => payload.tripId === driverTrip.id && payload.vehicleIdentifier,
    );
    const adminEvent = waitForEvent(
      adminSocket,
      'vehicle:position',
      (payload) => payload.tripId === driverTrip.id,
    );

    const response = await postLocations(driverTrip.id, driverToken, pair(AWAY, AWAY));
    expect(response.status).toBe(200);

    const [linePayload, tripPayload, adminPayload] = await Promise.all([
      lineEvent,
      tripEvent,
      adminEvent,
    ]);
    for (const payload of [linePayload, tripPayload, adminPayload]) {
      expect(payload).toMatchObject({ tripId: driverTrip.id, lineId });
      expect(payload.vehicleIdentifier).toMatch(/^V\d{2}$/);
      expect(payload.at).toBeTruthy();
    }

    adminSocket.close();
    guestSocket.close();
  });

  it('un socket sin autenticar no conecta', async () => {
    const socket = ioClient(socketUrl, { reconnection: false });
    const error = await new Promise((resolve) => socket.on('connect_error', resolve));
    expect(error.message).toBe('unauthorized');
    socket.close();
  });
});

describe('configuración de operación ausente', () => {
  it('responde 500 con SETTINGS_NOT_INITIALIZED, no un error genérico', async () => {
    const saved = (await OperationSettings.findOne()).toJSON();
    await OperationSettings.destroy({ where: {} });
    try {
      const response = await agent()
        .get(`/api/v1/lines/${lineId}/live`)
        .set('Authorization', `Bearer ${guestToken}`);
      expect(response.status).toBe(500);
      expect(response.body.error.code).toBe('SETTINGS_NOT_INITIALIZED');
      expect(response.body.error.message).toMatch(/npm run seed/);
    } finally {
      await OperationSettings.create(saved);
    }
  });
});
