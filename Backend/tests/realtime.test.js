import { beforeAll, afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import { io as ioClient } from 'socket.io-client';
import { sequelize, applySqlitePragmas } from '../src/db/connection.js';
import { createMigrator, createSeeder } from '../src/db/migrator.js';
import { createApp } from '../src/app.js';
import {
  attachRealtime,
  forgetLineIds,
  leaveTripRoom,
  publishToTripRoom,
} from '../src/realtime/index.js';
import { clearRateLimits } from '../src/shared/rateLimit.js';
import { GuestSession, Line, Route, Session, Shift, Trip, User } from '../src/db/models/index.js';
import { SOCKET_LIMITS } from '../src/config/constants.js';
import { env } from '../src/config/env.js';
import { autoCloseTrips } from '../src/jobs/index.js';
import { flushDeliveries } from '../src/modules/ntf/service.js';

// Suite de la capa Socket.IO (auditoría): payloads mal formados, tope de salas,
// presupuesto de eventos, sala del viaje tras desvincularse, vencimiento de los
// sockets de invitado y handshake que coincide con una revocación.

const app = createApp();
const agent = () => request(app);

let httpServer;
let socketUrl;
let driverToken;
let driverId;
let driverTrip;
let sockets = [];

async function login(identifier) {
  const response = await agent()
    .post('/api/v1/auth/login')
    .send({ identifier, password: process.env.ADMIN_SEED_PASSWORD });
  expect(response.status).toBe(200);
  return response.body.token;
}

async function newGuest() {
  const response = await agent().post('/api/v1/guest/sessions').expect(201);
  return response.body.token;
}

async function connect(token) {
  const socket = ioClient(socketUrl, { auth: { token }, reconnection: false });
  sockets.push(socket);
  await new Promise((resolve, reject) => {
    socket.on('connect', resolve);
    socket.on('connect_error', reject);
  });
  return socket;
}

const emitWithAck = (socket, event, payload) =>
  new Promise((resolve) => socket.emit(event, payload, resolve));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ¿Llega `event` al socket en `ms`?
function receives(socket, event, ms = 300) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    socket.once(event, () => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}

function disconnected(socket, ms = 3000) {
  return new Promise((resolve) => {
    if (socket.disconnected) return resolve(true);
    const timer = setTimeout(() => resolve(false), ms);
    socket.on('disconnect', () => {
      clearTimeout(timer);
      resolve(true);
    });
    return undefined;
  });
}

// Vincula a un invitado al vehículo del viaje en curso y devuelve el id de la vinculación.
async function linkGuest(token) {
  const link = await agent()
    .post('/api/v1/links')
    .set('Authorization', `Bearer ${token}`)
    .send({ linkCode: 'VB-001', method: 'QR' })
    .expect(201);
  return link.body.linkage.id;
}

beforeAll(async () => {
  await applySqlitePragmas(sequelize);
  await createMigrator(sequelize).up();
  await createSeeder(sequelize).up();

  driverToken = await login('carolina.rojas@voybus.cl');
  driverTrip = await Trip.findOne({
    include: [{ model: Shift, required: true }],
    order: [['id', 'ASC']],
  });
  driverId = (await Shift.findByPk(driverTrip.shiftId)).driverId;

  httpServer = http.createServer(app);
  attachRealtime(httpServer);
  await new Promise((resolve) => httpServer.listen(0, resolve));
  socketUrl = `http://localhost:${httpServer.address().port}`;
});

beforeEach(() => {
  clearRateLimits();
});

afterEach(() => {
  for (const socket of sockets) socket.close();
  sockets = [];
  vi.restoreAllMocks();
});

afterAll(async () => {
  await flushDeliveries();
  await new Promise((resolve) => httpServer.close(resolve));
  await sequelize.close();
});

describe('payloads mal formados', () => {
  it('ningún evento tumba el proceso y el socket sigue atendiendo eventos válidos', async () => {
    const socket = await connect(await newGuest());
    const garbage = [null, 7, 'texto', true, [], [null], { lineId: null }, { tripId: {} }];
    for (const event of [
      'line:subscribe',
      'line:unsubscribe',
      'trip:subscribe',
      'trip:unsubscribe',
    ]) {
      for (const payload of garbage) socket.emit(event, payload);
      // Sin payload, y con el ack en lugar del payload o en lugar de la función.
      socket.emit(event);
      socket.emit(event, null, 'no-soy-una-funcion');
      socket.emit(event, () => {});
    }
    // La ráfaga vació el cubo de eventos: se espera a que se recargue.
    await sleep(1500);

    expect(socket.connected).toBe(true);
    const line = await Line.findOne({ order: [['id', 'ASC']] });
    expect(await emitWithAck(socket, 'line:subscribe', { lineId: line.id })).toEqual({ ok: true });
  });

  it('responde ok:false a un trip:subscribe con payload nulo, con ack', async () => {
    const socket = await connect(await newGuest());
    expect(await emitWithAck(socket, 'trip:subscribe', null)).toEqual({ ok: false });
  });
});

describe('tope de salas por socket', () => {
  it('no deja pasar de MAX_LINE_ROOMS líneas y rechaza ids que no existen', async () => {
    const extra = SOCKET_LIMITS.MAX_LINE_ROOMS + 3;
    const existing = await Line.count();
    for (let i = 0; i < extra; i += 1) {
      await Line.create({
        code: `T${i}`,
        name: `Línea de prueba ${i}`,
        color: '#123456',
        searchText: `t${i} linea de prueba ${i}`,
      });
    }
    forgetLineIds(); // lo que hace el alta de una línea por la API de administración
    const lines = await Line.findAll({ order: [['id', 'ASC']] });
    expect(lines).toHaveLength(existing + extra);

    const unknown = await connect(await newGuest());
    expect(await emitWithAck(unknown, 'line:subscribe', { lineId: 999999 })).toEqual({
      ok: false,
    });

    const socket = await connect(await newGuest());
    let accepted = 0;
    for (const line of lines) {
      const response = await emitWithAck(socket, 'line:subscribe', { lineId: line.id });
      if (response.ok) accepted += 1;
    }
    expect(accepted).toBe(SOCKET_LIMITS.MAX_LINE_ROOMS);
    // Una línea ya suscrita sigue respondiendo ok aunque el cupo esté lleno
    // (primero se recarga el cubo de eventos que vació el recorrido).
    await sleep(1500);
    expect(await emitWithAck(socket, 'line:subscribe', { lineId: lines[0].id })).toEqual({
      ok: true,
    });
  });
});

describe('presupuesto de eventos', () => {
  it('una ráfaga de trip:subscribe ejecuta a lo más BURST_EVENTS consultas y corta la conexión', async () => {
    const socket = await connect(await newGuest());
    const query = vi.spyOn(Trip, 'findByPk');

    for (let i = 0; i < 1000; i += 1) socket.emit('trip:subscribe', { tripId: driverTrip.id });

    expect(await disconnected(socket)).toBe(true);
    expect(query.mock.calls.length).toBeLessThanOrEqual(SOCKET_LIMITS.BURST_EVENTS);
  });

  it('con el cubo vacío responde RATE_LIMITED sin consultar la base', async () => {
    const socket = await connect(await newGuest());
    const query = vi.spyOn(Trip, 'findByPk');
    const responses = [];
    for (let i = 0; i < SOCKET_LIMITS.BURST_EVENTS + 5; i += 1) {
      responses.push(emitWithAck(socket, 'trip:subscribe', { tripId: driverTrip.id }));
    }
    const settled = await Promise.all(responses);
    expect(settled.some((response) => response.error === 'RATE_LIMITED')).toBe(true);
    expect(query.mock.calls.length).toBeLessThanOrEqual(SOCKET_LIMITS.BURST_EVENTS);
  });
});

describe('sala del viaje al perder el derecho', () => {
  it('desvincularse saca al pasajero de la sala y deja de recibir los eventos del viaje', async () => {
    const guestToken = await newGuest();
    const linkageId = await linkGuest(guestToken);
    const socket = await connect(guestToken);
    expect(await emitWithAck(socket, 'trip:subscribe', { tripId: driverTrip.id })).toEqual({
      ok: true,
    });

    const before = receives(socket, 'probe');
    publishToTripRoom(driverTrip.id, 'probe', {});
    expect(await before).toBe(true);

    await agent()
      .post(`/api/v1/links/${linkageId}/unlink`)
      .set('Authorization', `Bearer ${guestToken}`)
      .send({})
      .expect(200);

    const after = receives(socket, 'probe');
    publishToTripRoom(driverTrip.id, 'probe', {});
    expect(await after).toBe(false);
    // Y no puede volver a entrar sin una vinculación activa.
    expect(await emitWithAck(socket, 'trip:subscribe', { tripId: driverTrip.id })).toEqual({
      ok: false,
    });
  });

  it('leaveTripRoom saca a un conductor de la sala de un viaje que ya no es suyo', async () => {
    const socket = await connect(driverToken);
    expect(await emitWithAck(socket, 'trip:subscribe', { tripId: driverTrip.id })).toEqual({
      ok: true,
    });
    const before = receives(socket, 'probe');
    publishToTripRoom(driverTrip.id, 'probe', {});
    expect(await before).toBe(true);

    leaveTripRoom({ userId: driverId }, driverTrip.id);
    const after = receives(socket, 'probe');
    publishToTripRoom(driverTrip.id, 'probe', {});
    expect(await after).toBe(false);
  });
});

describe('vencimiento de los sockets de invitado', () => {
  async function guestExpiringIn(ms) {
    const token = await newGuest();
    const { sub } = jwt.decode(token);
    await GuestSession.update({ expiresAt: new Date(Date.now() + ms) }, { where: { id: sub } });
    return { token, id: sub };
  }

  it('cierra el socket cuando vence la sesión del invitado', async () => {
    const { token } = await guestExpiringIn(500);
    const socket = await connect(token);
    expect(socket.connected).toBe(true);
    expect(await disconnected(socket, 3000)).toBe(true);
  });

  it('si la actividad alargó la ventana, el socket sigue abierto', async () => {
    const { token, id } = await guestExpiringIn(600);
    const socket = await connect(token);
    await GuestSession.update(
      { expiresAt: new Date(Date.now() + 60 * 60 * 1000) },
      { where: { id } },
    );
    expect(await disconnected(socket, 1500)).toBe(false);
    expect(socket.connected).toBe(true);
  });

  it('un invitado vencido no entra a la sala de un viaje aunque su socket siga abierto', async () => {
    const token = await newGuest();
    await linkGuest(token);
    const socket = await connect(token);
    await GuestSession.update(
      { expiresAt: new Date(Date.now() - 1000) },
      { where: { id: jwt.decode(token).sub } },
    );
    expect(await emitWithAck(socket, 'trip:subscribe', { tripId: driverTrip.id })).toEqual({
      ok: false,
    });
  });
});

describe('handshake que coincide con una revocación', () => {
  it('cierra el socket de una sesión que se revocó entre la autenticación y la unión a las salas', async () => {
    const token = await login(env.ADMIN_SEED_EMAIL);
    const { jti } = jwt.decode(token);

    // La revocación se confirma justo después de que socketAuth validó al usuario
    // y sin que nadie cierre los sockets (ya habría pasado antes de la unión).
    const original = User.findByPk.bind(User);
    vi.spyOn(User, 'findByPk').mockImplementationOnce(async (...args) => {
      const user = await original(...args);
      await Session.update({ revokedAt: new Date() }, { where: { jti } });
      return user;
    });

    const socket = ioClient(socketUrl, { auth: { token }, reconnection: false });
    sockets.push(socket);
    // Se escucha desde el inicio: un socket que aún no conectó también figura como desconectado.
    const gone = new Promise((resolve) => socket.on('disconnect', () => resolve('cerrado')));
    const outcome = await Promise.race([gone, sleep(3000).then(() => 'abierto')]);
    expect(outcome).toBe('cerrado');
  });
});

describe('evento trip:ended', () => {
  let adminToken;
  let lineId;
  let nextSequence = 50;

  function waitForPayload(socket, event, predicate, ms = 1500) {
    return new Promise((resolve) => {
      const onEvent = (payload) => {
        if (!predicate || predicate(payload)) {
          clearTimeout(timer);
          socket.off(event, onEvent);
          resolve(payload);
        }
      };
      const timer = setTimeout(() => {
        socket.off(event, onEvent);
        resolve(null);
      }, ms);
      socket.on(event, onEvent);
    });
  }

  async function subscribeToLine() {
    const socket = await connect(await newGuest());
    expect(await emitWithAck(socket, 'line:subscribe', { lineId })).toEqual({ ok: true });
    return socket;
  }

  function createTrip(overrides = {}) {
    nextSequence += 1;
    return Trip.create({
      shiftId: driverTrip.shiftId,
      routeId: driverTrip.routeId,
      sequence: nextSequence,
      scheduledStart: new Date(Date.now() - 30 * 60000),
      actualStart: new Date(Date.now() - 30 * 60000),
      status: 'IN_PROGRESS',
      ...overrides,
    });
  }

  beforeAll(async () => {
    adminToken = await login(env.ADMIN_SEED_EMAIL);
    lineId = (await Route.findByPk(driverTrip.routeId)).lineId;
  });

  it('llega en la sala de la línea cuando el conductor termina el viaje', async () => {
    const trip = await createTrip();
    const socket = await subscribeToLine();
    const ended = waitForPayload(socket, 'trip:ended', (payload) => payload.tripId === trip.id);

    await agent()
      .post(`/api/v1/driver/trips/${trip.id}/finish`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ reasonNote: 'Término anticipado de prueba' })
      .expect(200);

    const payload = await ended;
    expect(payload).toMatchObject({
      tripId: trip.id,
      lineId,
      status: 'FINISHED',
      endReason: 'EARLY_FINISH',
    });
    expect(payload.endedAt).toBeTruthy();
  });

  it('llega en la sala de la línea cuando el admin cancela un viaje en curso', async () => {
    const trip = await createTrip();
    const socket = await subscribeToLine();
    const ended = waitForPayload(socket, 'trip:ended', (payload) => payload.tripId === trip.id);

    await agent()
      .post(`/api/v1/admin/trips/${trip.id}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const payload = await ended;
    expect(payload).toMatchObject({
      tripId: trip.id,
      lineId,
      status: 'CANCELLED',
      endReason: 'ADMIN',
    });
    expect(payload.endedAt).toBeTruthy();
  });

  it('llega en la sala de la línea cuando autoCloseTrips cierra un viaje vencido', async () => {
    const trip = await createTrip({ arrivedTerminalAt: new Date(Date.now() - 20 * 60000) });
    const socket = await subscribeToLine();
    const ended = waitForPayload(socket, 'trip:ended', (payload) => payload.tripId === trip.id);

    expect(await autoCloseTrips()).toBe(1);

    const payload = await ended;
    expect(payload).toMatchObject({
      tripId: trip.id,
      lineId,
      status: 'FINISHED',
      endReason: 'AUTO_CLOSED',
    });
    expect(payload.endedAt).toBeTruthy();
  });

  it('no llega al cancelar un viaje programado (SCHEDULED)', async () => {
    const trip = await createTrip({
      status: 'SCHEDULED',
      actualStart: null,
      scheduledStart: new Date(Date.now() + 60 * 60000),
    });
    const socket = await subscribeToLine();
    const ended = waitForPayload(socket, 'trip:ended', (entry) => entry.tripId === trip.id, 300);

    await agent()
      .post(`/api/v1/admin/trips/${trip.id}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(await ended).toBeNull();
  });
});
