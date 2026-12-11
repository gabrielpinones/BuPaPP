import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import http from 'node:http';
import bcrypt from 'bcrypt';
import { io as ioClient } from 'socket.io-client';
import { sequelize, applySqlitePragmas } from '../src/db/connection.js';
import { createMigrator, createSeeder } from '../src/db/migrator.js';
import { createApp } from '../src/app.js';
import { attachRealtime } from '../src/realtime/index.js';
import { clearRateLimits } from '../src/shared/rateLimit.js';
import {
  Driver,
  RouteStop,
  Session,
  Shift,
  Stop,
  StopRequest,
  Trip,
  TripStop,
  User,
  Vehicle,
} from '../src/db/models/index.js';
import {
  BCRYPT_ROUNDS,
  LINK_RATE_LIMIT,
  MAX_STOP_REQUESTS_PER_LINKAGE,
  STOP_REQUEST_RATE_LIMIT,
} from '../src/config/constants.js';
import { env } from '../src/config/env.js';

// Suite del módulo VIA (VIA-01 a VIA-03, C45 a C52): vínculo por QR o
// código con un viaje en curso (C46), desvinculación, solicitud de parada
// con Idempotency-Key (C50), anticipación mínima (C49), estados SENT/NEXT
// (C52), cancelación solo ENVIADA (C48) y transiciones dentro del lote de
// GPS según los ciclos de vida del README.

const app = createApp();
const agent = () => request(app);

let driverToken; // Carolina Rojas (viaje 1, vehículo V01 / VB-001)
let trip; // su viaje en curso
let stops; // paraderos ordenados del recorrido [{id, code, latitude, longitude}]

let httpServer;
let socketUrl;

// Invitados con sesión propia (A y B se vinculan al viaje 1).
const guests = {};

async function login(identifier, password = process.env.ADMIN_SEED_PASSWORD) {
  const response = await agent().post('/api/v1/auth/login').send({ identifier, password });
  expect(response.status).toBe(200);
  return response.body.token;
}

async function newGuest() {
  const response = await agent().post('/api/v1/guest/sessions').expect(201);
  return response.body.token;
}

function post(path, token, body, headers = {}) {
  return agent().post(path).set('Authorization', `Bearer ${token}`).set(headers).send(body);
}

function postLocations(token, locations) {
  return post(`/api/v1/driver/trips/${trip.id}/locations`, token, { locations });
}

// Sockets creados en la suite: afterAll los cierra para que el servidor HTTP
// pueda apagar sin esperar conexiones abiertas.
const sockets = [];
function connectSocket(token) {
  const socket = ioClient(socketUrl, { auth: { token } });
  sockets.push(socket);
  return socket;
}

function pair(from, to, baseTime = Date.now()) {
  return [
    { ...from, accuracyM: 5, recordedAt: new Date(baseTime).toISOString() },
    { ...to, accuracyM: 5, recordedAt: new Date(baseTime + 5000).toISOString() },
  ];
}

function along(from, to, t) {
  return {
    latitude: from.latitude + (to.latitude - from.latitude) * t,
    longitude: from.longitude + (to.longitude - from.longitude) * t,
  };
}

// Punto desplazado ~200 m en perpendicular al tramo (para saltarse un paradero).
function offLine(from, to, t, offsetM = 200) {
  const base = along(from, to, t);
  const dx = (to.longitude - from.longitude) * 111320 * Math.cos((base.latitude * Math.PI) / 180);
  const dy = (to.latitude - from.latitude) * 111320;
  const length = Math.hypot(dx, dy) || 1;
  return {
    latitude: base.latitude + (-dx / length) * (offsetM / 111320),
    longitude:
      base.longitude +
      (dy / length) * (offsetM / (111320 * Math.cos((base.latitude * Math.PI) / 180))),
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

  driverToken = await login('carolina.rojas@voybus.cl');

  trip = await Trip.findOne({
    include: [{ model: Shift, required: true, include: [{ model: Driver, required: true }] }],
    order: [['id', 'ASC']],
  });
  const routeStops = await RouteStop.findAll({
    where: { routeId: trip.routeId },
    order: [['stopOrder', 'ASC']],
    include: [{ model: Stop, required: true }],
  });
  stops = routeStops.map((routeStop) => ({
    id: routeStop.Stop.id,
    code: routeStop.Stop.code,
    latitude: routeStop.Stop.latitude,
    longitude: routeStop.Stop.longitude,
  }));

  guests.a = await newGuest();
  guests.b = await newGuest();

  // Cuenta de pasajero registrada (sin pasar por el correo: la fila se crea
  // verificada directamente, el flujo de registro ya tiene su suite en ACC).
  await User.create({
    role: 'PASSENGER',
    name: 'Pasajera Pruebas',
    email: 'pasajera.pruebas@test.cl',
    authProvider: 'EMAIL',
    passwordHash: await bcrypt.hash('Pas#Clave123', BCRYPT_ROUNDS),
    verifiedAt: new Date(),
    termsAcceptedAt: new Date(),
  });

  httpServer = http.createServer(app);
  attachRealtime(httpServer);
  await new Promise((resolve) => httpServer.listen(0, resolve));
  socketUrl = `http://localhost:${httpServer.address().port}`;
});

beforeEach(() => {
  clearRateLimits();
});

afterAll(async () => {
  for (const socket of sockets) socket.close();
  await new Promise((resolve) => httpServer.close(resolve));
  await sequelize.close();
});

describe('vinculación (VIA-01, C46)', () => {
  it('vincula por QR y devuelve los paraderos aún no superados', async () => {
    const response = await post('/api/v1/links', guests.a, { linkCode: 'VB-001', method: 'QR' });
    expect(response.status).toBe(201);
    expect(response.body.linkage).toMatchObject({ tripId: trip.id, method: 'QR' });
    expect(response.body.trip).toMatchObject({ direction: 'OUTBOUND', vehicleIdentifier: 'V01' });
    expect(response.body.trip.line.code).toBe('101');
    expect(response.body.stops).toHaveLength(stops.length);
    expect(response.body.stops[0]).toMatchObject({ code: stops[0].code, stopOrder: 1 });
  });

  it('exige un código existente y un viaje en curso del vehículo (C46)', async () => {
    const badCode = await post('/api/v1/links', guests.b, { linkCode: 'VB-999', method: 'CODE' });
    expect(badCode.status).toBe(404);
    expect(badCode.body.error.code).toBe('LINK_CODE_NOT_FOUND');

    await Vehicle.create({
      identifier: 'V90',
      licensePlate: 'ZZZZ99',
      linkCode: 'VB-900',
      capacity: 30,
    });
    const noTrip = await post('/api/v1/links', guests.b, { linkCode: 'VB-900', method: 'CODE' });
    // Igual que un código desconocido: no delata qué códigos existen (auditoría).
    expect(noTrip.status).toBe(404);
    expect(noTrip.body.error).toEqual(badCode.body.error);
  });

  it('permite una sola vinculación activa por pasajero', async () => {
    const again = await post('/api/v1/links', guests.a, { linkCode: 'VB-001', method: 'QR' });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_LINKED');
  });

  it('también vincula cuentas de pasajero registradas', async () => {
    const token = await login('pasajera.pruebas@test.cl', 'Pas#Clave123');
    const response = await post('/api/v1/links', token, { linkCode: 'VB-002', method: 'CODE' });
    expect(response.status).toBe(201);
    expect(response.body.linkage.method).toBe('CODE');
    expect(response.body.trip.vehicleIdentifier).toBe('V02');
    guests.passenger = token;
  });

  it('exige autenticación', async () => {
    const response = await agent().post('/api/v1/links').send({ linkCode: 'VB-001', method: 'QR' });
    expect(response.status).toBe(401);
  });

  it('muestra el bus de un código antes de vincular, sin crear la vinculación', async () => {
    const token = await newGuest();
    const preview = (linkCode, bearer = token) =>
      agent()
        .get('/api/v1/links/preview')
        .query({ linkCode })
        .set('Authorization', `Bearer ${bearer}`);

    const response = await preview('VB-001');
    expect(response.status).toBe(200);
    expect(response.body.trip).toMatchObject({
      id: trip.id,
      direction: 'OUTBOUND',
      vehicleIdentifier: 'V01',
    });
    expect(response.body.trip.line.code).toBe('101');

    // La vista previa no vincula: la misma sesión puede vincularse después.
    const linked = await post('/api/v1/links', token, { linkCode: 'VB-001', method: 'QR' });
    expect(linked.status).toBe(201);
    await post(`/api/v1/links/${linked.body.linkage.id}/unlink`, token, {});

    // Un código desconocido responde igual que al vincular (no delata qué códigos existen).
    const unknown = await preview('VB-999');
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('LINK_CODE_NOT_FOUND');
    expect((await preview('')).status).toBe(400);
    expect((await agent().get('/api/v1/links/preview').query({ linkCode: 'VB-001' })).status).toBe(
      401,
    );
  });
});

describe('solicitud de parada (VIA-02, C49, C50, C52)', () => {
  let linkageId;
  let requestId;

  it('requiere el header Idempotency-Key (C50)', async () => {
    const created = await post('/api/v1/links', guests.b, { linkCode: 'VB-001', method: 'CODE' });
    expect(created.status).toBe(201);
    linkageId = created.body.linkage.id;

    const missing = await post(`/api/v1/links/${linkageId}/stop-requests`, guests.b, {
      stopId: stops[2].id,
    });
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it('un destino que no es el siguiente paradero nace ENVIADA (C52)', async () => {
    const response = await post(
      `/api/v1/links/${linkageId}/stop-requests`,
      guests.b,
      { stopId: stops[2].id },
      { 'Idempotency-Key': 'clave-via-b-000001' },
    );
    expect(response.status).toBe(201);
    expect(response.body.request).toMatchObject({ status: 'SENT', stopId: stops[2].id });
    requestId = response.body.request.id;
  });

  it('rechaza una segunda solicitud abierta en la misma vinculación', async () => {
    const response = await post(
      `/api/v1/links/${linkageId}/stop-requests`,
      guests.b,
      { stopId: stops[3].id },
      { 'Idempotency-Key': 'clave-via-b-000002' },
    );
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('OPEN_REQUEST_EXISTS');
  });

  it('la misma clave de idempotencia devuelve la misma solicitud; con otro destino, 409', async () => {
    const retry = await post(
      `/api/v1/links/${linkageId}/stop-requests`,
      guests.b,
      { stopId: stops[2].id },
      { 'Idempotency-Key': 'clave-via-b-000001' },
    );
    expect(retry.status).toBe(200);
    expect(retry.body.request.id).toBe(requestId);
    expect(retry.body.duplicated).toBe(true);

    const mismatch = await post(
      `/api/v1/links/${linkageId}/stop-requests`,
      guests.b,
      { stopId: stops[3].id },
      { 'Idempotency-Key': 'clave-via-b-000001' },
    );
    expect(mismatch.status).toBe(409);
    expect(mismatch.body.error.code).toBe('IDEMPOTENCY_MISMATCH');
  });

  it('cancelar funciona solo mientras está ENVIADA (C48)', async () => {
    const cancel = await post(
      `/api/v1/links/${linkageId}/stop-requests/${requestId}/cancel`,
      guests.b,
      {},
    );
    expect(cancel.status).toBe(200);
    expect(cancel.body).toMatchObject({ status: 'CLOSED', closeReason: 'CANCELLED_BY_PASSENGER' });

    const again = await post(
      `/api/v1/links/${linkageId}/stop-requests/${requestId}/cancel`,
      guests.b,
      {},
    );
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('REQUEST_NOT_SENT');
  });

  it('pedir el siguiente paradero con el vehículo lejos nace PRÓXIMA', async () => {
    // El vehículo queda lejos del primer paradero: la distancia al siguiente
    // supera los 150 m de C49.
    await Trip.update(
      {
        lastLatitude: stops[3].latitude,
        lastLongitude: stops[3].longitude,
        lastLocationAt: new Date(),
      },
      { where: { id: trip.id } },
    );
    const response = await post(
      `/api/v1/links/${linkageId}/stop-requests`,
      guests.b,
      { stopId: stops[0].id },
      { 'Idempotency-Key': 'clave-via-b-000003' },
    );
    expect(response.status).toBe(201);
    expect(response.body.request.status).toBe('NEXT');
    requestId = response.body.request.id; // queda abierta para el GPS
  });

  it('rechaza pedir el siguiente paradero con el vehículo a menos de 150 m (C49)', async () => {
    const near = await newGuest();
    const linked = await post('/api/v1/links', near, { linkCode: 'VB-001', method: 'CODE' });
    expect(linked.status).toBe(201);
    // Vehículo a ~100 m del primer paradero.
    await Trip.update(
      {
        lastLatitude: stops[0].latitude + 100 / 111320,
        lastLongitude: stops[0].longitude,
        lastLocationAt: new Date(),
      },
      { where: { id: trip.id } },
    );
    const response = await post(
      `/api/v1/links/${linked.body.linkage.id}/stop-requests`,
      near,
      { stopId: stops[0].id },
      { 'Idempotency-Key': 'clave-via-near-0001' },
    );
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('TOO_CLOSE_TO_STOP');
    await post(`/api/v1/links/${linked.body.linkage.id}/unlink`, near, {});
  });
});

describe('transiciones con el lote de GPS (ciclos de vida)', () => {
  // Al llegar aquí, el invitado B tiene una solicitud NEXT abierta para el
  // primer paradero (P01) del viaje 1.
  const c = () => stops.map(({ latitude, longitude }) => ({ latitude, longitude }));

  it('cierra PRÓXIMA con STOP_PASSED al superar el paradero y avisa por Socket.IO', async () => {
    const [p1, p2] = c();
    const socket = connectSocket(guests.b);
    await new Promise((resolve) => socket.on('connect', resolve));
    const ack = await new Promise((resolve) =>
      socket.emit('trip:subscribe', { tripId: trip.id }, resolve),
    );
    expect(ack).toEqual({ ok: true });

    const event = waitForEvent(
      socket,
      'request:status',
      (payload) => payload.closeReason === 'STOP_PASSED',
    );
    const response = await postLocations(driverToken, pair(p1, along(p1, p2, 0.5)));
    expect(response.status).toBe(200);
    const payload = await event;
    expect(payload).toMatchObject({ status: 'CLOSED', closeReason: 'STOP_PASSED' });

    const request = await sequelize.query(
      'SELECT status, close_reason FROM stop_requests ORDER BY id DESC LIMIT 1',
      { type: sequelize.QueryTypes.SELECT },
    );
    expect(request[0]).toMatchObject({ status: 'CLOSED', close_reason: 'STOP_PASSED' });
    socket.close();
  });

  it('pasa ENVIADA a PRÓXIMA cuando el destino se convierte en el siguiente paradero', async () => {
    const linkage = await sequelize.query(
      'SELECT id FROM linkages WHERE unlinked_at IS NULL ORDER BY id DESC LIMIT 1',
      { type: sequelize.QueryTypes.SELECT },
    );
    const [, p2, p3] = c();
    const created = await post(
      `/api/v1/links/${linkage[0].id}/stop-requests`,
      guests.b,
      { stopId: stops[2].id },
      { 'Idempotency-Key': 'clave-via-b-000004' },
    );
    expect(created.status).toBe(201);
    expect(created.body.request.status).toBe('SENT');

    // Supera P02: P03 pasa a ser el siguiente paradero.
    const response = await postLocations(driverToken, pair(p2, along(p2, p3, 0.3)));
    expect(response.status).toBe(200);
    const request = await sequelize.query(
      'SELECT status FROM stop_requests ORDER BY id DESC LIMIT 1',
      { type: sequelize.QueryTypes.SELECT },
    );
    expect(request[0].status).toBe('NEXT');
  });

  it('cierra con STOP_PASSED al superar el destino', async () => {
    const [, , p3, p4] = c();
    const response = await postLocations(driverToken, pair(along(p3, p4, 0.4), p3));
    expect(response.status).toBe(200);
    const request = await sequelize.query(
      'SELECT status, close_reason FROM stop_requests ORDER BY id DESC LIMIT 1',
      { type: sequelize.QueryTypes.SELECT },
    );
    expect(request[0]).toMatchObject({ status: 'CLOSED', close_reason: 'STOP_PASSED' });
  });

  it('cierra con UNREGISTERED_PASS si el vehículo salta el destino sin registrarlo', async () => {
    const linkage = await sequelize.query(
      'SELECT id FROM linkages WHERE unlinked_at IS NULL ORDER BY id DESC LIMIT 1',
      { type: sequelize.QueryTypes.SELECT },
    );
    const [, , , p4, p5, p6] = c();
    const created = await post(
      `/api/v1/links/${linkage[0].id}/stop-requests`,
      guests.b,
      { stopId: stops[4].id },
      { 'Idempotency-Key': 'clave-via-b-000005' },
    );
    expect(created.body.request.status).toBe('SENT'); // el siguiente es P04

    // Pasa P04 y P06 saltándose P05 por una desviación.
    const detour = offLine(p5, p6, 0.6);
    const response = await postLocations(driverToken, [
      { ...p4, accuracyM: 5, recordedAt: new Date().toISOString() },
      { ...detour, accuracyM: 5, recordedAt: new Date(Date.now() + 5000).toISOString() },
      { ...p6, accuracyM: 5, recordedAt: new Date(Date.now() + 10000).toISOString() },
    ]);
    expect(response.status).toBe(200);

    const tripStops = await TripStop.findAll({
      where: { tripId: trip.id },
      order: [['stopOrder', 'ASC']],
    });
    expect(tripStops.map((row) => row.passStatus)).toEqual([
      'PASSED',
      'PASSED',
      'PASSED',
      'PASSED',
      'UNREGISTERED',
      'PASSED',
    ]);
    const request = await sequelize.query(
      'SELECT status, close_reason FROM stop_requests ORDER BY id DESC LIMIT 1',
      { type: sequelize.QueryTypes.SELECT },
    );
    expect(request[0]).toMatchObject({ status: 'CLOSED', close_reason: 'UNREGISTERED_PASS' });
  });

  it('rechaza solicitar un paradero ya superado o ajeno al recorrido', async () => {
    const linkage = await sequelize.query(
      'SELECT id FROM linkages WHERE unlinked_at IS NULL ORDER BY id DESC LIMIT 1',
      { type: sequelize.QueryTypes.SELECT },
    );
    const passed = await post(
      `/api/v1/links/${linkage[0].id}/stop-requests`,
      guests.b,
      { stopId: stops[0].id },
      { 'Idempotency-Key': 'clave-via-b-000006' },
    );
    expect(passed.status).toBe(409);
    expect(passed.body.error.code).toBe('STOP_ALREADY_PASSED');

    const foreign = await post(
      `/api/v1/links/${linkage[0].id}/stop-requests`,
      guests.b,
      { stopId: 999999 },
      { 'Idempotency-Key': 'clave-via-b-000007' },
    );
    expect(foreign.status).toBe(404);
    expect(foreign.body.error.code).toBe('STOP_NOT_IN_ROUTE');
  });
});

describe('desvinculación y estado (VIA-01, VIA-03)', () => {
  let linkageB;

  it('desvincular cierra la vinculación; repetir responde 409', async () => {
    const linkage = await sequelize.query(
      'SELECT id FROM linkages WHERE unlinked_at IS NULL AND guest_session_id IS NOT NULL ORDER BY id DESC LIMIT 1',
      { type: sequelize.QueryTypes.SELECT },
    );
    const id = linkage[0].id;
    linkageB = id;
    const response = await post(`/api/v1/links/${id}/unlink`, guests.b, {});
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ id, endReason: 'UNLINKED' });

    const again = await post(`/api/v1/links/${id}/unlink`, guests.b, {});
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('LINKAGE_CLOSED');
  });

  it('devuelve el estado de la vinculación al reconectar (VIA-03)', async () => {
    const response = await agent()
      .get(`/api/v1/links/${linkageB}`)
      .set('Authorization', `Bearer ${guests.b}`)
      .expect(200);
    expect(response.body).toMatchObject({ status: 'CLOSED', endReason: 'UNLINKED' });
    expect(response.body.trip.vehicleIdentifier).toBe('V01');
    expect(response.body.stops).toHaveLength(0); // cerrada: sin paraderos pendientes
    expect(response.body.requests.length).toBeGreaterThan(0);
    expect(response.body.trip.position).toBeNull(); // cerrada: ya no sigue al bus
  });

  it('entrega la última posición del bus al vinculado aunque el público ya no lo vea', async () => {
    const mine = await post('/api/v1/links', guests.b, { linkCode: 'VB-001', method: 'QR' });
    expect(mine.status).toBe(201);
    const state = () =>
      agent()
        .get(`/api/v1/links/${mine.body.linkage.id}`)
        .set('Authorization', `Bearer ${guests.b}`)
        .expect(200);

    const tripRow = await Trip.findByPk(trip.id);
    const original = tripRow.lastLocationAt;
    try {
      await tripRow.update({ lastLocationAt: new Date() });
      expect((await state()).body.trip.position).toMatchObject({
        latitude: tripRow.lastLatitude,
        longitude: tripRow.lastLongitude,
        stale: false,
      });

      // 20 min sin datos: la vista pública lo oculta (C43), el vinculado lo sigue viendo en gris.
      const old = new Date(Date.now() - 20 * 60 * 1000);
      await tripRow.update({ lastLocationAt: old });
      const stale = (await state()).body.trip.position;
      expect(stale).toMatchObject({ stale: true });
      expect(new Date(stale.at).getTime()).toBe(old.getTime());
    } finally {
      await tripRow.update({ lastLocationAt: original });
      await post(`/api/v1/links/${mine.body.linkage.id}/unlink`, guests.b, {});
    }
  });

  it('no deja ver vinculaciones ajenas', async () => {
    const mine = await post('/api/v1/links', guests.b, { linkCode: 'VB-001', method: 'QR' });
    expect(mine.status).toBe(201);
    const foreign = await agent()
      .get(`/api/v1/links/${mine.body.linkage.id}`)
      .set('Authorization', `Bearer ${guests.a}`);
    expect(foreign.status).toBe(404);
    await post(`/api/v1/links/${mine.body.linkage.id}/unlink`, guests.b, {});
  });
});

describe('sala del viaje (VIA-03, C43)', () => {
  it('solo entran el conductor del viaje, los admin y pasajeros vinculados', async () => {
    const stranger = await newGuest();
    const strangerSocket = connectSocket(stranger);
    const driverSocket = connectSocket(driverToken);
    await Promise.all([
      new Promise((resolve) => strangerSocket.on('connect', resolve)),
      new Promise((resolve) => driverSocket.on('connect', resolve)),
    ]);

    const denied = await new Promise((resolve) =>
      strangerSocket.emit('trip:subscribe', { tripId: trip.id }, resolve),
    );
    expect(denied).toEqual({ ok: false });

    const allowed = await new Promise((resolve) =>
      driverSocket.emit('trip:subscribe', { tripId: trip.id }, resolve),
    );
    expect(allowed).toEqual({ ok: true });

    // El invitado sin vincular no recibe eventos del viaje.
    let strangerEvents = 0;
    strangerSocket.on('vehicle:position', () => {
      strangerEvents += 1;
    });
    const position = { latitude: stops[0].latitude, longitude: stops[0].longitude };
    const response = await postLocations(driverToken, pair(position, position));
    expect(response.status).toBe(200);
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(strangerEvents).toBe(0);

    strangerSocket.close();
    driverSocket.close();
  });
});

describe('límite de intentos fallidos del código de vínculo (C45)', () => {
  const wrongCode = (index) => `VB-8${String(index).padStart(5, '0')}`;
  const link = (token, linkCode, extraHeaders = {}, target = app) =>
    request(target)
      .post('/api/v1/links')
      .set('Authorization', `Bearer ${token}`)
      .set(extraHeaders)
      .send({ linkCode, method: 'CODE' });

  it('bloquea tras LINK_RATE_LIMIT.MAX_FAILURES códigos erróneos y los aciertos no gastan cupo', async () => {
    const token = await newGuest();

    // Un acierto antes de fallar: devuelve su cupo, así que no cuenta.
    const linked = await link(token, 'VB-001');
    expect(linked.status).toBe(201);
    await post(`/api/v1/links/${linked.body.linkage.id}/unlink`, token, {});

    for (let i = 0; i < LINK_RATE_LIMIT.MAX_FAILURES; i += 1) {
      expect((await link(token, wrongCode(i))).status).toBe(404);
    }
    const blocked = await link(token, wrongCode(LINK_RATE_LIMIT.MAX_FAILURES));
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');

    // Con el cupo agotado tampoco pasa el código correcto, ni con otra sesión de la misma IP.
    expect((await link(token, 'VB-001')).status).toBe(429);
    expect((await link(await newGuest(), 'VB-001')).status).toBe(429);
  });

  it('los fallos de la vista previa gastan el mismo cupo que la vinculación', async () => {
    const token = await newGuest();
    for (let i = 0; i < LINK_RATE_LIMIT.MAX_FAILURES; i += 1) {
      const response = await agent()
        .get('/api/v1/links/preview')
        .query({ linkCode: wrongCode(i) })
        .set('Authorization', `Bearer ${token}`);
      expect(response.status).toBe(404);
    }
    expect((await link(token, 'VB-001')).status).toBe(429);
  });

  it('un código con formato inválido no gasta cupo (lo rechaza la validación)', async () => {
    const token = await newGuest();
    for (let i = 0; i < LINK_RATE_LIMIT.MAX_FAILURES + 5; i += 1) {
      const response = await post('/api/v1/links', token, { linkCode: '', method: 'CODE' });
      expect(response.status).toBe(400);
    }
    expect((await link(token, wrongCode(0))).status).toBe(404);
  });

  it('sin TRUST_PROXY, X-Forwarded-For no sirve para esquivar el límite', async () => {
    const token = await newGuest();
    for (let i = 0; i < LINK_RATE_LIMIT.MAX_FAILURES; i += 1) {
      const response = await link(token, wrongCode(i), { 'X-Forwarded-For': `203.0.113.${i + 1}` });
      expect(response.status).toBe(404);
    }
    const spoofed = await link(token, wrongCode(99), { 'X-Forwarded-For': '198.51.100.7' });
    expect(spoofed.status).toBe(429);
  });

  it('con TRUST_PROXY=1 cada cliente detrás del proxy tiene su propio cupo, y cada sesión el suyo', async () => {
    const original = env.TRUST_PROXY;
    env.TRUST_PROXY = 1;
    try {
      const proxied = createApp();
      const token = await newGuest();
      for (let i = 0; i < LINK_RATE_LIMIT.MAX_FAILURES; i += 1) {
        const response = await link(
          token,
          wrongCode(i),
          { 'X-Forwarded-For': '203.0.113.9' },
          proxied,
        );
        expect(response.status).toBe(404);
      }
      const sameClient = await link(
        token,
        wrongCode(98),
        { 'X-Forwarded-For': '203.0.113.9' },
        proxied,
      );
      expect(sameClient.status).toBe(429);
      // Otro cliente con su propia sesión tiene su propio cupo.
      const otherClient = await link(
        await newGuest(),
        wrongCode(99),
        { 'X-Forwarded-For': '203.0.113.10' },
        proxied,
      );
      expect(otherClient.status).toBe(404);
      // La misma sesión desde otra dirección no gana intentos nuevos (auditoría).
      const sameSessionElsewhere = await link(
        token,
        wrongCode(97),
        { 'X-Forwarded-For': '203.0.113.10' },
        proxied,
      );
      expect(sameSessionElsewhere.status).toBe(429);
    } finally {
      env.TRUST_PROXY = original;
    }
  });
});

describe('sockets de sesiones revocadas o vencidas', () => {
  const PASSWORD = 'Cierre#Clave1';
  const connected = (socket) =>
    new Promise((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', reject);
    });
  const disconnected = (socket, ms = 3000) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('el socket siguió conectado')), ms);
      socket.once('disconnect', (reason) => {
        clearTimeout(timer);
        resolve(reason);
      });
    });
  const stillConnected = async (socket) => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    return socket.connected;
  };
  const newUser = async (email) =>
    User.create({
      role: 'PASSENGER',
      name: 'Sockets',
      email,
      authProvider: 'EMAIL',
      passwordHash: await bcrypt.hash(PASSWORD, BCRYPT_ROUNDS),
      verifiedAt: new Date(),
      termsAcceptedAt: new Date(),
    });
  // Un usuario con una sesión y un socket conectado por cada token pedido. Los
  // oyentes se ponen al crear cada socket: si se agregan después, el evento ya pasó.
  const openSockets = async (email, sessions = 1) => {
    const user = await newUser(email);
    const tokens = [];
    const sockets = [];
    const ready = [];
    for (let i = 0; i < sessions; i += 1) {
      tokens.push(await login(email, PASSWORD));
      sockets.push(connectSocket(tokens[i]));
      ready.push(connected(sockets[i]));
    }
    await Promise.all(ready);
    return { user, tokens, sockets };
  };

  it('cerrar sesión cierra el socket de esa sesión y no el de otra del mismo usuario', async () => {
    const { tokens, sockets } = await openSockets('sock1@test.cl', 2);
    const gone = disconnected(sockets[0]);
    await post('/api/v1/auth/logout', tokens[0]).expect(200);
    expect(await gone).toBe('io server disconnect');
    expect(await stillConnected(sockets[1])).toBe(true);
  });

  it('cambiar la contraseña cierra los sockets de todas sus sesiones, no los de otro usuario', async () => {
    const mine = await openSockets('sock2@test.cl', 2);
    const other = await openSockets('sock3@test.cl');
    const gone = mine.sockets.map((socket) => disconnected(socket));
    const changed = await post('/api/v1/auth/password/change', mine.tokens[0], {
      currentPassword: PASSWORD,
      password: 'Nueva#Clave12',
      confirmPassword: 'Nueva#Clave12',
    });
    expect(changed.status).toBe(200);
    await Promise.all(gone);
    expect(await stillConnected(other.sockets[0])).toBe(true);
  });

  it('un admin que deshabilita la cuenta cierra sus sockets', async () => {
    const { user, sockets } = await openSockets('sock4@test.cl');
    const admin = await login(env.ADMIN_SEED_EMAIL);
    const gone = disconnected(sockets[0]);
    const disabled = await post(`/api/v1/admin/users/${user.id}/disable`, admin);
    expect(disabled.status).toBe(200);
    expect(await gone).toBe('io server disconnect');
  });

  it('el socket se cierra solo cuando vence la sesión', async () => {
    const user = await newUser('sock5@test.cl');
    const token = await login('sock5@test.cl', PASSWORD);
    await Session.update({ expiresAt: new Date(Date.now() + 700) }, { where: { userId: user.id } });
    const socket = connectSocket(token);
    const ready = connected(socket);
    const gone = disconnected(socket);
    await ready;
    expect(await gone).toBe('io server disconnect');
  });
});

describe('historial de solicitudes acotado por vinculación (auditoría)', () => {
  // Filas CERRADAS de relleno, como las que deja crear y cancelar en bucle.
  async function fillHistory(linkageId, count) {
    const stopId = stops[0].id;
    const rows = Array.from({ length: count }, (_, n) => ({
      linkageId,
      stopId,
      status: 'CLOSED',
      closeReason: 'UNLINKED',
      idempotencyKey: `relleno-${linkageId}-${n}`,
      requestedAt: new Date(Date.now() - (count - n) * 1000),
      closedAt: new Date(Date.now() - (count - n) * 1000 + 500),
    }));
    await StopRequest.bulkCreate(rows);
  }

  async function newLinkage() {
    const guest = await newGuest();
    const created = await post('/api/v1/links', guest, { linkCode: 'VB-001', method: 'CODE' });
    expect(created.status).toBe(201);
    return { guest, linkageId: created.body.linkage.id };
  }

  const requestStop = (linkageId, guest, stopId, key) =>
    post(`/api/v1/links/${linkageId}/stop-requests`, guest, { stopId }, { 'Idempotency-Key': key });

  it('la solicitud siguiente al tope se rechaza con 429', async () => {
    const { guest, linkageId } = await newLinkage();
    await fillHistory(linkageId, MAX_STOP_REQUESTS_PER_LINKAGE);
    const response = await requestStop(linkageId, guest, stops[0].id, 'clave-sobre-el-tope-01');
    expect(response.status).toBe(429);
    expect(response.body.error.code).toBe('STOP_REQUEST_LIMIT');
    expect(await StopRequest.count({ where: { linkageId } })).toBe(MAX_STOP_REQUESTS_PER_LINKAGE);
  });

  it('con una fila menos que el tope todavía se puede pedir', async () => {
    const { guest, linkageId } = await newLinkage();
    await fillHistory(linkageId, MAX_STOP_REQUESTS_PER_LINKAGE - 1);
    // Las pruebas anteriores ya superaron los paraderos del viaje: basta con que el
    // tope no sea lo que rechaza la solicitud.
    const response = await requestStop(linkageId, guest, stops[0].id, 'clave-bajo-el-tope-01');
    expect(response.status).not.toBe(429);
    expect(response.body.error?.code).not.toBe('STOP_REQUEST_LIMIT');
  });

  it('GET /links/:id devuelve a lo más las últimas N solicitudes', async () => {
    const { guest, linkageId } = await newLinkage();
    await fillHistory(linkageId, MAX_STOP_REQUESTS_PER_LINKAGE + 25);
    const response = await agent()
      .get(`/api/v1/links/${linkageId}`)
      .set('Authorization', `Bearer ${guest}`)
      .expect(200);
    expect(response.body.requests).toHaveLength(MAX_STOP_REQUESTS_PER_LINKAGE);
    // Son las más recientes: la lista viene de la más nueva a la más antigua.
    const times = response.body.requests.map((item) => new Date(item.requestedAt).getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });

  it('crear y cancelar tiene un tope por sesión, no por IP', async () => {
    const { guest, linkageId } = await newLinkage();
    const other = await newLinkage();
    // Las solicitudes fallidas (destino que no es del recorrido) también gastan cupo.
    for (let n = 0; n < STOP_REQUEST_RATE_LIMIT.MAX_REQUESTS; n += 1) {
      await requestStop(linkageId, guest, 999999, `clave-limite-${String(n).padStart(4, '0')}`);
    }
    const blocked = await requestStop(linkageId, guest, 999999, 'clave-limite-final-00');
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    // Otra sesión desde la misma IP no se ve afectada.
    const unaffected = await requestStop(other.linkageId, other.guest, 999999, 'clave-otra-ses-01');
    expect(unaffected.status).toBe(404);
  });
});

describe('viaje al que se vincula el pasajero (auditoría)', () => {
  // Un segundo turno en curso sobre el mismo vehículo, con su viaje: el del conductor
  // que está operando ahora. El viaje de la semilla queda como el que quedó abierto antes.
  async function startAnotherShift({ shiftStatus = 'IN_PROGRESS', actualStart }) {
    const seedShift = await Shift.findByPk(trip.shiftId);
    const created = await Shift.create({
      driverId: seedShift.driverId,
      vehicleId: seedShift.vehicleId,
      createdBy: seedShift.createdBy,
      scheduledStart: new Date(),
      scheduledEnd: new Date(Date.now() + 60 * 60 * 1000),
      actualStart,
      status: shiftStatus,
    });
    const newTrip = await Trip.create({
      shiftId: created.id,
      routeId: trip.routeId,
      sequence: 1,
      scheduledStart: new Date(),
      actualStart,
      status: 'IN_PROGRESS',
    });
    return { shift: created, trip: newTrip };
  }
  const finish = async ({ shift, trip: openTrip }) => {
    await openTrip.update({ status: 'FINISHED', actualEnd: new Date() });
    await shift.update({ status: 'FINISHED', actualEnd: new Date() });
  };

  it('el pasajero queda en el viaje más reciente, no en uno que quedó abierto antes', async () => {
    const current = await startAnotherShift({ actualStart: new Date(Date.now() + 60 * 1000) });
    const guest = await newGuest();
    const response = await post('/api/v1/links', guest, { linkCode: 'VB-001', method: 'CODE' });
    expect(response.status).toBe(201);
    expect(response.body.linkage.tripId).toBe(current.trip.id);
    expect(response.body.linkage.tripId).not.toBe(trip.id);
    await post(`/api/v1/links/${response.body.linkage.id}/unlink`, guest, {});
    await finish(current);
  });

  it('un viaje en curso bajo un turno ya terminado no capta pasajeros', async () => {
    // El viaje de la semilla se aparta un momento: quedan el huérfano (de id menor, bajo un
    // turno terminado) y el viaje del turno que sí opera el vehículo.
    await trip.update({ status: 'SCHEDULED' });
    const orphan = await startAnotherShift({
      shiftStatus: 'FINISHED',
      actualStart: new Date(Date.now() - 120 * 1000),
    });
    const current = await startAnotherShift({ actualStart: new Date(Date.now() - 60 * 1000) });
    try {
      const guest = await newGuest();
      const response = await post('/api/v1/links', guest, { linkCode: 'VB-001', method: 'CODE' });
      expect(response.status).toBe(201);
      expect(response.body.linkage.tripId).toBe(current.trip.id);
      expect(response.body.linkage.tripId).not.toBe(orphan.trip.id);
      await post(`/api/v1/links/${response.body.linkage.id}/unlink`, guest, {});
    } finally {
      await orphan.trip.update({ status: 'FINISHED', actualEnd: new Date() });
      await finish(current);
      await trip.update({ status: 'IN_PROGRESS' });
    }
  });
});
