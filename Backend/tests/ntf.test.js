import { beforeAll, afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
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
  FavoriteLine,
  Incident,
  Line,
  Notification,
  Preference,
  PushToken,
  Route,
  RouteStop,
  Shift,
  Stop,
  Trip,
  TripStop,
  User,
  Vehicle,
} from '../src/db/models/index.js';
import { BCRYPT_ROUNDS, MAX_PUSH_TOKENS_PER_OWNER } from '../src/config/constants.js';
import { flushDeliveries, notifyGuests, notifyUsers } from '../src/modules/ntf/service.js';
import { setPushProvider } from '../src/modules/ntf/push.js';
import {
  detectLostLocation,
  detectShiftsNotStarted,
  purgeOldNotifications,
  purgeStalePushTokens,
  sendShiftReminders,
} from '../src/modules/ntf/jobs.service.js';

// Suite del módulo NTF (NTF-01 a NTF-03; C02, C29, C55, C60, C67, C81 a C86):
// bandeja y tokens, entrega push con preferencias, tiempo real, los avisos de
// cada evento y las tareas programadas de aviso.

const app = createApp();
const agent = () => request(app);

const MIN = 60000;
const DAY = 24 * 60 * MIN;
const PASSWORD = 'Ntf#Clave123';

// Proveedor de push simulado: registra los mensajes y responde ok por defecto.
let pushReply = (messages) => messages.map(() => ({ status: 'ok' }));
const pushSend = vi.fn(async (messages) => pushReply(messages));

let admin;
let adminUser;
let vehicles; // V01..V10 ordenados
let seedTrip; // viaje en curso de Carolina (V01)
let stops; // paraderos ordenados de ese recorrido
let routeId;
let lineId;
let carolina;
let carolinaToken;
let passengers; // { one, two, disabled }
let passengerTokens; // { one, two }

let httpServer;
let socketUrl;
const sockets = [];

function connectSocket(token) {
  const socket = ioClient(socketUrl, { auth: { token } });
  sockets.push(socket);
  return socket;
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

async function login(identifier, password = process.env.ADMIN_SEED_PASSWORD) {
  const response = await agent().post('/api/v1/auth/login').send({ identifier, password });
  expect(response.status).toBe(200);
  return response.body.token;
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });
const get = (path, token) => agent().get(path).set(auth(token));
const post = (path, token, body = {}, headers = {}) =>
  agent().post(path).set(auth(token)).set(headers).send(body);
const put = (path, token, body = {}) => agent().put(path).set(auth(token)).send(body);
const del = (path, token) => agent().delete(path).set(auth(token));

async function newGuest() {
  const response = await agent().post('/api/v1/guest/sessions').expect(201);
  return response.body.token;
}

// El id de la sesión de invitado viaja como `sub` del JWT.
function guestIdOf(token) {
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).sub;
}

async function createUser({ email, name, role = 'PASSENGER', rut }) {
  const user = await User.create({
    role,
    name,
    email,
    authProvider: 'EMAIL',
    passwordHash: await bcrypt.hash(PASSWORD, BCRYPT_ROUNDS),
    verifiedAt: new Date(),
    termsAcceptedAt: new Date(),
  });
  await Preference.create({ userId: user.id });
  if (role === 'DRIVER') await Driver.create({ userId: user.id, rut });
  return user;
}

let driverCounter = 0;
// Conductor con un turno y un viaje EN CURSO propios, con sus paraderos
// copiados: cada escenario trabaja sobre su viaje sin pisar a los demás.
async function createLiveTrip(vehicle, { stopStatus = 'PENDING', lastLocationAt } = {}) {
  driverCounter += 1;
  const user = await createUser({
    email: `conductor.ntf${driverCounter}@voybus.cl`,
    name: `Conductor Ntf ${driverCounter}`,
    role: 'DRIVER',
    rut: `${20000000 + driverCounter}-${driverCounter % 10}`,
  });
  const shift = await Shift.create({
    driverId: user.id,
    vehicleId: vehicle.id,
    createdBy: adminUser.id,
    scheduledStart: new Date(Date.now() - 60 * MIN),
    scheduledEnd: new Date(Date.now() + 6 * 60 * MIN),
    actualStart: new Date(Date.now() - 55 * MIN),
    status: 'IN_PROGRESS',
  });
  const trip = await Trip.create({
    shiftId: shift.id,
    routeId,
    sequence: 1,
    scheduledStart: new Date(Date.now() - 50 * MIN),
    actualStart: new Date(Date.now() - 50 * MIN),
    status: 'IN_PROGRESS',
    lastLatitude: stops[3].latitude,
    lastLongitude: stops[3].longitude,
    lastLocationAt: lastLocationAt ?? new Date(),
  });
  const routeStops = await RouteStop.findAll({ where: { routeId }, order: [['stopOrder', 'ASC']] });
  await TripStop.bulkCreate(
    routeStops.map((routeStop) => ({
      tripId: trip.id,
      stopId: routeStop.stopId,
      stopOrder: routeStop.stopOrder,
      passStatus: stopStatus,
    })),
  );
  return { user, shift, trip, token: await login(user.email, PASSWORD) };
}

// Vincula a un pasajero (cuenta o invitado) al vehículo y, si se indica,
// pide parada en un paradero. Devuelve el id de la vinculación y la solicitud.
async function linkAndRequest(token, vehicle, stopId, key) {
  const linked = await post('/api/v1/links', token, { linkCode: vehicle.linkCode, method: 'CODE' });
  expect(linked.status).toBe(201);
  const linkageId = linked.body.linkage.id;
  if (!stopId) return { linkageId };
  const requested = await post(
    `/api/v1/links/${linkageId}/stop-requests`,
    token,
    { stopId },
    { 'Idempotency-Key': key },
  );
  expect(requested.status).toBe(201);
  return { linkageId, request: requested.body.request };
}

const noticesOf = (where) => Notification.findAll({ where, order: [['id', 'ASC']] });

beforeAll(async () => {
  await applySqlitePragmas(sequelize);
  await createMigrator(sequelize).up();
  await createSeeder(sequelize).up();

  admin = await login('admin@voybus.cl');
  adminUser = await User.findOne({ where: { email: 'admin@voybus.cl' } });
  carolina = await User.findOne({ where: { email: 'carolina.rojas@voybus.cl' } });
  carolinaToken = await login('carolina.rojas@voybus.cl');
  vehicles = await Vehicle.findAll({ order: [['identifier', 'ASC']] });

  const carolinaShift = await Shift.findOne({ where: { driverId: carolina.id } });
  seedTrip = await Trip.findOne({ where: { shiftId: carolinaShift.id } });
  routeId = seedTrip.routeId;
  lineId = (await Route.findByPk(routeId)).lineId;
  const routeStops = await RouteStop.findAll({
    where: { routeId },
    order: [['stopOrder', 'ASC']],
    include: [{ model: Stop, required: true }],
  });
  stops = routeStops.map((routeStop) => ({
    id: routeStop.Stop.id,
    code: routeStop.Stop.code,
    latitude: routeStop.Stop.latitude,
    longitude: routeStop.Stop.longitude,
  }));

  passengers = {
    one: await createUser({ email: 'pasajero.uno@voybus.cl', name: 'Pasajero Uno' }),
    two: await createUser({ email: 'pasajero.dos@voybus.cl', name: 'Pasajero Dos' }),
    disabled: await createUser({ email: 'pasajero.baja@voybus.cl', name: 'Pasajero Baja' }),
  };
  passengerTokens = {
    one: await login('pasajero.uno@voybus.cl', PASSWORD),
    two: await login('pasajero.dos@voybus.cl', PASSWORD),
  };

  setPushProvider({ send: pushSend });

  httpServer = http.createServer(app);
  attachRealtime(httpServer);
  await new Promise((resolve) => httpServer.listen(0, resolve));
  socketUrl = `http://127.0.0.1:${httpServer.address().port}`;
});

beforeEach(() => {
  clearRateLimits();
  pushSend.mockClear();
  pushReply = (messages) => messages.map(() => ({ status: 'ok' }));
});

afterAll(async () => {
  for (const socket of sockets) socket.close();
  await flushDeliveries();
  await new Promise((resolve) => httpServer.close(resolve));
  await sequelize.close();
});

describe('bandeja de avisos (NTF-01 a NTF-03, C82)', () => {
  let ids;

  beforeAll(async () => {
    const make = (userId, type, dedupKey) =>
      Notification.create({
        userId,
        type,
        message: `Aviso ${dedupKey}`,
        payload: {},
        relatedType: 'line',
        relatedId: lineId,
        dedupKey,
      });
    ids = {
      a: (await make(passengers.one.id, 'ROUTE_INCIDENT', 'inbox-a')).id,
      b: (await make(passengers.one.id, 'TRIP_CANCELLED', 'inbox-b')).id,
      c: (await make(passengers.one.id, 'ROUTE_INCIDENT', 'inbox-c')).id,
      other: (await make(passengers.two.id, 'ROUTE_INCIDENT', 'inbox-other')).id,
    };
  });

  it('exige sesión', async () => {
    const response = await agent().get('/api/v1/notifications');
    expect(response.status).toBe(401);
  });

  it('lista solo los avisos propios, del más nuevo al más antiguo, con paginación', async () => {
    const response = await get('/api/v1/notifications?pageSize=2', passengerTokens.one);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ total: 3, page: 1, pageSize: 2 });
    expect(response.body.items.map((item) => item.id)).toEqual([ids.c, ids.b]);
    expect(response.body.items[0]).toMatchObject({
      type: 'ROUTE_INCIDENT',
      relatedType: 'line',
      relatedId: lineId,
      readAt: null,
    });
    expect(response.body.items[0].createdAt).toBeTruthy();
    const second = await get('/api/v1/notifications?pageSize=2&page=2', passengerTokens.one);
    expect(second.body.items.map((item) => item.id)).toEqual([ids.a]);
  });

  it('filtra por tipo y por no leídos', async () => {
    const byType = await get('/api/v1/notifications?type=TRIP_CANCELLED', passengerTokens.one);
    expect(byType.body.items.map((item) => item.id)).toEqual([ids.b]);
    const invalid = await get('/api/v1/notifications?type=NO_EXISTE', passengerTokens.one);
    expect(invalid.status).toBe(400);

    await post(`/api/v1/notifications/${ids.a}/read`, passengerTokens.one);
    const unread = await get('/api/v1/notifications?unread=true', passengerTokens.one);
    expect(unread.body.total).toBe(2);
    expect(unread.body.items.map((item) => item.id)).not.toContain(ids.a);
  });

  it('marcar como leído es idempotente y conserva la primera fecha', async () => {
    const first = await post(`/api/v1/notifications/${ids.b}/read`, passengerTokens.one);
    expect(first.status).toBe(200);
    expect(first.body.readAt).toBeTruthy();
    const again = await post(`/api/v1/notifications/${ids.b}/read`, passengerTokens.one);
    expect(again.body.readAt).toBe(first.body.readAt);
  });

  it('no deja leer ni borrar los avisos de otro usuario', async () => {
    const read = await post(`/api/v1/notifications/${ids.other}/read`, passengerTokens.one);
    expect(read.status).toBe(404);
    const remove = await del(`/api/v1/notifications/${ids.other}`, passengerTokens.one);
    expect(remove.status).toBe(404);
    expect(await Notification.findByPk(ids.other)).toBeTruthy();
  });

  it('borra un aviso propio (C82)', async () => {
    const response = await del(`/api/v1/notifications/${ids.c}`, passengerTokens.one);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ deleted: true });
    expect(await Notification.findByPk(ids.c)).toBeNull();
    const list = await get('/api/v1/notifications', passengerTokens.one);
    expect(list.body.total).toBe(2);
  });

  it('el invitado ve solo los avisos de su sesión (NTF-01)', async () => {
    const guest = await newGuest();
    const guestSessionId = guestIdOf(guest);
    await notifyGuests({
      guestSessionIds: [guestSessionId],
      type: 'STOP_NEXT',
      message: 'Tu paradero es el siguiente',
      relatedType: 'trip',
      relatedId: seedTrip.id,
      dedupKey: 'guest-inbox-1',
    });
    const response = await get('/api/v1/notifications', guest);
    expect(response.body.total).toBe(1);
    expect(response.body.items[0].type).toBe('STOP_NEXT');
    const other = await get('/api/v1/notifications', await newGuest());
    expect(other.body.total).toBe(0);
  });

  it('marcar como leído un NEW_INCIDENT no cambia la incidencia (NTF-03, C73)', async () => {
    const reported = await agent()
      .post('/api/v1/driver/incidents')
      .set(auth(carolinaToken))
      .field('type', 'ROUTE')
      .field('severity', 'MEDIUM')
      .field('description', 'Calle cerrada por obras en el centro');
    expect(reported.status).toBe(201);
    const [notice] = await noticesOf({
      userId: adminUser.id,
      type: 'NEW_INCIDENT',
      relatedId: reported.body.id,
    });
    expect(notice).toBeTruthy();
    const read = await post(`/api/v1/notifications/${notice.id}/read`, admin);
    expect(read.status).toBe(200);
    expect((await Incident.findByPk(reported.body.id)).status).toBe('OPEN');
  });
});

describe('marcar todos los avisos como leídos', () => {
  const READ_AT = new Date('2026-01-15T10:00:00.000Z');
  let owner;
  let ownerToken;
  let neighbor;
  let neighborToken;
  let alreadyRead;
  let neighborNotice;

  beforeAll(async () => {
    owner = await createUser({
      email: 'todos.leidos@voybus.cl',
      name: 'Admin Lector',
      role: 'ADMIN',
    });
    neighbor = await createUser({
      email: 'todos.vecino@voybus.cl',
      name: 'Admin Vecino',
      role: 'ADMIN',
    });
    ownerToken = await login(owner.email, PASSWORD);
    neighborToken = await login(neighbor.email, PASSWORD);
    const make = (userId, dedupKey, readAt = null) =>
      Notification.create({
        userId,
        type: 'NEW_INCIDENT',
        message: `Aviso ${dedupKey}`,
        payload: {},
        relatedType: 'line',
        relatedId: lineId,
        dedupKey,
        readAt,
      });
    await make(owner.id, 'read-all-1');
    await make(owner.id, 'read-all-2');
    await make(owner.id, 'read-all-3');
    alreadyRead = await make(owner.id, 'read-all-old', READ_AT);
    neighborNotice = await make(neighbor.id, 'read-all-neighbor');
  });

  it('exige sesión', async () => {
    const response = await agent().post('/api/v1/notifications/read-all');
    expect(response.status).toBe(401);
  });

  it('marca como leídas solo las propias y conserva la fecha de las ya leídas', async () => {
    const response = await post('/api/v1/notifications/read-all', ownerToken);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ updated: 3 });

    const mine = await noticesOf({ userId: owner.id });
    expect(mine.every((notice) => notice.readAt !== null)).toBe(true);
    await alreadyRead.reload();
    expect(alreadyRead.readAt.toISOString()).toBe(READ_AT.toISOString());
    await neighborNotice.reload();
    expect(neighborNotice.readAt).toBeNull();
  });

  it('es idempotente: la segunda llamada no actualiza nada', async () => {
    const response = await post('/api/v1/notifications/read-all', ownerToken);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ updated: 0 });
  });

  it('el contador de no leídos queda en 0', async () => {
    const unread = await get('/api/v1/notifications?unread=true', ownerToken);
    expect(unread.body.total).toBe(0);
    const neighborUnread = await get('/api/v1/notifications?unread=true', neighborToken);
    expect(neighborUnread.body.total).toBe(1);
  });

  it('el invitado lo usa y solo toca los avisos de su sesión', async () => {
    const guest = await newGuest();
    const guestSessionId = guestIdOf(guest);
    const otherGuest = await newGuest();
    const otherGuestSessionId = guestIdOf(otherGuest);
    await notifyGuests({
      guestSessionIds: [guestSessionId, otherGuestSessionId],
      type: 'STOP_NEXT',
      message: 'Tu paradero es el siguiente',
      relatedType: 'trip',
      relatedId: seedTrip.id,
      dedupKey: 'guest-read-all',
    });
    const response = await post('/api/v1/notifications/read-all', guest);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ updated: 1 });
    const [mine] = await noticesOf({ guestSessionId });
    expect(mine.readAt).not.toBeNull();
    const [theirs] = await noticesOf({ guestSessionId: otherGuestSessionId });
    expect(theirs.readAt).toBeNull();
  });
});

describe('avisos de incidencia a los administradores', () => {
  const report = () =>
    agent()
      .post('/api/v1/driver/incidents')
      .set(auth(carolinaToken))
      .field('type', 'ROUTE')
      .field('severity', 'MEDIUM')
      .field('description', 'Desvío por evento masivo en el centro');

  it('un admin conectado por socket recibe notification:new con NEW_INCIDENT', async () => {
    const socket = connectSocket(admin);
    await new Promise((resolve) => socket.on('connect', resolve));
    const event = waitForEvent(
      socket,
      'notification:new',
      (payload) => payload.type === 'NEW_INCIDENT',
    );
    const reported = await report();
    expect(reported.status).toBe(201);
    const payload = await event;
    // El cliente cuenta los avisos en vivo solo si readAt llega como null.
    expect(payload).toMatchObject({
      type: 'NEW_INCIDENT',
      relatedId: reported.body.id,
      readAt: null,
    });
    await flushDeliveries();
  });

  it('un admin no ve los avisos de otro admin', async () => {
    const other = await createUser({
      email: 'ajeno.avisos@voybus.cl',
      name: 'Admin Ajeno',
      role: 'ADMIN',
    });
    const otherToken = await login(other.email, PASSWORD);
    const reported = await report();
    expect(reported.status).toBe(201);
    const [mineForOther] = await noticesOf({
      userId: other.id,
      type: 'NEW_INCIDENT',
      relatedId: reported.body.id,
    });
    const [mineForAdmin] = await noticesOf({
      userId: adminUser.id,
      type: 'NEW_INCIDENT',
      relatedId: reported.body.id,
    });
    expect(mineForOther.id).not.toBe(mineForAdmin.id);

    const seenByOther = await get('/api/v1/notifications?pageSize=100', otherToken);
    const seenByAdmin = await get('/api/v1/notifications?pageSize=100', admin);
    const otherIds = seenByOther.body.items.map((item) => item.id);
    const adminIds = seenByAdmin.body.items.map((item) => item.id);
    expect(otherIds).toContain(mineForOther.id);
    expect(otherIds).not.toContain(mineForAdmin.id);
    expect(adminIds).toContain(mineForAdmin.id);
    expect(adminIds).not.toContain(mineForOther.id);
    const read = await post(`/api/v1/notifications/${mineForAdmin.id}/read`, otherToken);
    expect(read.status).toBe(404);
  });
});

describe('tokens de push (C02, C16)', () => {
  const token = 'ExponentPushToken[ntf-token-uno]';

  it('rechaza un token que no es de Expo', async () => {
    const response = await post('/api/v1/push-tokens', passengerTokens.one, {
      token: 'no-es-un-token',
      platform: 'ANDROID',
    });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_PUSH_TOKEN');
  });

  it('valida la plataforma y exige sesión', async () => {
    const badPlatform = await post('/api/v1/push-tokens', passengerTokens.one, {
      token,
      platform: 'WINDOWS',
    });
    expect(badPlatform.status).toBe(400);
    const anonymous = await agent().post('/api/v1/push-tokens').send({ token, platform: 'IOS' });
    expect(anonymous.status).toBe(401);
  });

  it('registra el token y, si cambia de cuenta, pasa al nuevo dueño', async () => {
    const first = await post('/api/v1/push-tokens', passengerTokens.one, {
      token,
      platform: 'ANDROID',
    });
    expect(first.status).toBe(201);
    expect(first.body).toEqual({ registered: true });
    expect((await PushToken.findOne({ where: { token } })).userId).toBe(passengers.one.id);

    const moved = await post('/api/v1/push-tokens', passengerTokens.two, {
      token,
      platform: 'IOS',
    });
    expect(moved.status).toBe(201);
    const record = await PushToken.findAll({ where: { token } });
    expect(record).toHaveLength(1);
    expect(record[0]).toMatchObject({ userId: passengers.two.id, platform: 'IOS' });
  });

  it('el invitado registra su token y solo borra los propios', async () => {
    const guest = await newGuest();
    const guestToken = 'ExponentPushToken[ntf-token-guest]';
    const created = await post('/api/v1/push-tokens', guest, {
      token: guestToken,
      platform: 'ANDROID',
    });
    expect(created.status).toBe(201);
    expect((await PushToken.findOne({ where: { token: guestToken } })).guestSessionId).toBeTruthy();

    const foreign = await del(
      `/api/v1/push-tokens/${encodeURIComponent(guestToken)}`,
      passengerTokens.one,
    );
    expect(foreign.status).toBe(404);
    const own = await del(`/api/v1/push-tokens/${encodeURIComponent(guestToken)}`, guest);
    expect(own.status).toBe(200);
    expect(await PushToken.findOne({ where: { token: guestToken } })).toBeNull();
  });

  it('borra el token propio al cerrar sesión (C16)', async () => {
    const response = await del(
      `/api/v1/push-tokens/${encodeURIComponent(token)}`,
      passengerTokens.two,
    );
    expect(response.status).toBe(200);
    expect(await PushToken.findOne({ where: { token } })).toBeNull();
  });
});

describe('tokens de push: tope por dueño y fin con la sesión (auditoría)', () => {
  const tokenOf = (n) => `ExponentPushToken[tope-${String(n).padStart(3, '0')}]`;
  const register = (token, value, platform = 'ANDROID') =>
    post('/api/v1/push-tokens', token, { token: value, platform });
  const countOf = (userId) => PushToken.count({ where: { userId } });

  async function newPassenger(email) {
    const user = await createUser({ email, name: email });
    return { user, token: await login(email, PASSWORD) };
  }

  it('el token número 11 reemplaza al más antiguo y un aviso envía a lo más 10 mensajes', async () => {
    const { user, token } = await newPassenger('push.tope@voybus.cl');
    for (let n = 0; n < MAX_PUSH_TOKENS_PER_OWNER + 2; n += 1) {
      await register(token, tokenOf(n)).expect(201);
    }
    expect(await countOf(user.id)).toBe(MAX_PUSH_TOKENS_PER_OWNER);
    // Se fueron los dos más antiguos, quedan los más recientes.
    expect(await PushToken.findOne({ where: { token: tokenOf(0) } })).toBeNull();
    expect(await PushToken.findOne({ where: { token: tokenOf(1) } })).toBeNull();
    expect(await PushToken.findOne({ where: { token: tokenOf(11) } })).not.toBeNull();

    await notifyUsers({
      userIds: [user.id],
      type: 'ROUTE_INCIDENT',
      message: 'Aviso con muchos tokens',
      payload: {},
      relatedType: 'line',
      relatedId: lineId,
      dedupKey: 'push-tope',
    });
    await flushDeliveries();
    expect(pushSend).toHaveBeenCalledTimes(1);
    expect(pushSend.mock.calls[0][0]).toHaveLength(MAX_PUSH_TOKENS_PER_OWNER);
  });

  it('los registros simultáneos tampoco pasan del tope', async () => {
    const { user, token } = await newPassenger('push.paralelo@voybus.cl');
    const responses = await Promise.all(
      Array.from({ length: 25 }, (_, n) => register(token, tokenOf(100 + n))),
    );
    expect(responses.every((response) => response.status === 201)).toBe(true);
    expect(await countOf(user.id)).toBeLessThanOrEqual(MAX_PUSH_TOKENS_PER_OWNER);
  });

  it('limita los registros por IP', async () => {
    const { token } = await newPassenger('push.limite@voybus.cl');
    for (let n = 0; n < 100; n += 1) await register(token, tokenOf(200)).expect(201);
    await register(token, tokenOf(200)).expect(429);
  });

  it('cerrar sesión borra los tokens de esa sesión y deja los de otra', async () => {
    const { user, token: first } = await newPassenger('push.logout@voybus.cl');
    const second = await login('push.logout@voybus.cl', PASSWORD);
    await register(first, tokenOf(300)).expect(201);
    await register(second, tokenOf(301)).expect(201);

    await post('/api/v1/auth/logout', first).expect(200);
    expect(await PushToken.findOne({ where: { token: tokenOf(300) } })).toBeNull();
    expect(await PushToken.findOne({ where: { token: tokenOf(301) } })).not.toBeNull();
    expect(await countOf(user.id)).toBe(1);
  });

  it('cambiar la contraseña y deshabilitar la cuenta borran todos los tokens', async () => {
    const changed = await newPassenger('push.cambio@voybus.cl');
    await register(changed.token, tokenOf(310)).expect(201);
    await post('/api/v1/auth/password/change', changed.token, {
      currentPassword: PASSWORD,
      password: 'Nueva#Clave123',
      confirmPassword: 'Nueva#Clave123',
    }).expect(200);
    expect(await countOf(changed.user.id)).toBe(0);

    const disabled = await newPassenger('push.baja@voybus.cl');
    await register(disabled.token, tokenOf(311)).expect(201);
    await post(`/api/v1/admin/users/${disabled.user.id}/disable`, admin).expect(200);
    expect(await countOf(disabled.user.id)).toBe(0);
  });

  it('una cuenta deshabilitada no recibe push aunque conserve un token', async () => {
    const user = await createUser({ email: 'push.deshabilitada@voybus.cl', name: 'Deshabilitada' });
    await PushToken.create({
      userId: user.id,
      token: tokenOf(320),
      platform: 'IOS',
      lastSeenAt: new Date(),
    });
    await User.update({ status: 'DISABLED' }, { where: { id: user.id } });
    await notifyUsers({
      userIds: [user.id],
      type: 'ROUTE_INCIDENT',
      message: 'No debe salir',
      payload: {},
      relatedType: 'line',
      relatedId: lineId,
      dedupKey: 'push-deshabilitada',
    });
    await flushDeliveries();
    expect(pushSend).not.toHaveBeenCalled();
  });

  it('la purga borra los tokens que no se ven hace más de 90 días', async () => {
    const user = await createUser({ email: 'push.purga@voybus.cl', name: 'Purga' });
    await PushToken.create({
      userId: user.id,
      token: tokenOf(330),
      platform: 'IOS',
      lastSeenAt: new Date(Date.now() - 91 * DAY),
    });
    await PushToken.create({
      userId: user.id,
      token: tokenOf(331),
      platform: 'IOS',
      lastSeenAt: new Date(Date.now() - 10 * DAY),
    });
    expect(await purgeStalePushTokens()).toBe(1);
    expect(await countOf(user.id)).toBe(1);
  });
});

describe('entrega push y preferencias (C02, C29, C57)', () => {
  const pushToken = 'ExponentPushToken[ntf-push-pasajero]';
  const notice = (overrides = {}) => ({
    userIds: [passengers.one.id],
    type: 'ROUTE_INCIDENT',
    message: 'Incidencia en tu recorrido',
    payload: { incidentId: 1 },
    relatedType: 'line',
    relatedId: lineId,
    dedupKey: `push-${Math.random()}`,
    ...overrides,
  });

  beforeAll(async () => {
    await PushToken.create({
      userId: passengers.one.id,
      token: pushToken,
      platform: 'ANDROID',
      lastSeenAt: new Date(),
    });
  });

  it('envía el aviso al dispositivo con los datos para abrirlo', async () => {
    await notifyUsers(notice());
    await flushDeliveries();
    expect(pushSend).toHaveBeenCalledTimes(1);
    const [message] = pushSend.mock.calls[0][0];
    expect(message).toMatchObject({
      to: pushToken,
      title: 'VoyBus',
      body: 'Incidencia en tu recorrido',
      priority: 'default',
      data: { type: 'ROUTE_INCIDENT', relatedType: 'line', relatedId: lineId },
    });
    expect(message.data.notificationId).toBeTypeOf('number');
  });

  it('no llama al proveedor si el usuario no tiene tokens', async () => {
    await notifyUsers(notice({ userIds: [passengers.two.id] }));
    await flushDeliveries();
    expect(pushSend).not.toHaveBeenCalled();
  });

  it('con la preferencia desactivada guarda el aviso pero no envía push', async () => {
    const saved = await put('/api/v1/me/preferences', passengerTokens.one, {
      theme: 'AUTO',
      notificationsByType: { TRIP_CANCELLED: false },
    });
    expect(saved.status).toBe(200);
    const dedupKey = 'push-pref-off';
    await notifyUsers(notice({ type: 'TRIP_CANCELLED', dedupKey }));
    await flushDeliveries();
    expect(pushSend).not.toHaveBeenCalled();
    expect(await Notification.count({ where: { userId: passengers.one.id, dedupKey } })).toBe(1);
    await put('/api/v1/me/preferences', passengerTokens.one, {
      theme: 'AUTO',
      notificationsByType: {},
    });
  });

  it('las alertas bloqueadas salen siempre, con prioridad alta (C29, C57)', async () => {
    await Preference.update(
      { notificationsByType: { STOP_NEXT: false } },
      { where: { userId: passengers.one.id } },
    );
    await notifyUsers(notice({ type: 'STOP_NEXT', dedupKey: 'push-locked' }));
    await flushDeliveries();
    expect(pushSend).toHaveBeenCalledTimes(1);
    expect(pushSend.mock.calls[0][0][0].priority).toBe('high');
    await Preference.update({ notificationsByType: {} }, { where: { userId: passengers.one.id } });
  });

  it('no duplica el aviso ni el push si el evento se repite (C82)', async () => {
    const repeated = notice({ dedupKey: 'push-dedup' });
    expect(await notifyUsers(repeated)).toBe(1);
    expect(await notifyUsers(repeated)).toBe(0);
    await flushDeliveries();
    expect(pushSend).toHaveBeenCalledTimes(1);
    expect(
      await Notification.count({ where: { userId: passengers.one.id, dedupKey: 'push-dedup' } }),
    ).toBe(1);
  });

  it('borra el token que Expo ya no reconoce', async () => {
    pushReply = (messages) =>
      messages.map(() => ({ status: 'error', error: 'DeviceNotRegistered' }));
    await notifyUsers(notice({ dedupKey: 'push-stale-token' }));
    await flushDeliveries();
    expect(pushSend).toHaveBeenCalledTimes(1);
    expect(await PushToken.findOne({ where: { token: pushToken } })).toBeNull();
    await PushToken.create({
      userId: passengers.one.id,
      token: pushToken,
      platform: 'ANDROID',
      lastSeenAt: new Date(),
    });
  });

  it('un fallo del proveedor no rompe la operación de negocio', async () => {
    pushSend.mockRejectedValueOnce(new Error('Expo caído'));
    const created = await notifyUsers(notice({ dedupKey: 'push-provider-down' }));
    expect(created).toBe(1);
    await expect(flushDeliveries()).resolves.toBeUndefined();
    expect(
      await Notification.count({
        where: { userId: passengers.one.id, dedupKey: 'push-provider-down' },
      }),
    ).toBe(1);
  });

  it('el invitado recibe el push del viaje sin preferencias (C30)', async () => {
    const guest = await newGuest();
    const guestSessionId = guestIdOf(guest);
    const guestToken = 'ExponentPushToken[ntf-push-invitado]';
    await post('/api/v1/push-tokens', guest, { token: guestToken, platform: 'IOS' });
    await notifyGuests({
      guestSessionIds: [guestSessionId],
      type: 'TRIP_CANCELLED',
      message: 'Se canceló tu viaje',
      relatedType: 'trip',
      relatedId: seedTrip.id,
      dedupKey: 'push-guest',
    });
    await flushDeliveries();
    expect(pushSend).toHaveBeenCalledTimes(1);
    expect(pushSend.mock.calls[0][0][0].to).toBe(guestToken);
  });

  it('publica notification:new por Socket.IO solo a la sala del destinatario', async () => {
    const mine = connectSocket(passengerTokens.one);
    const theirs = connectSocket(passengerTokens.two);
    await Promise.all([
      new Promise((resolve) => mine.on('connect', resolve)),
      new Promise((resolve) => theirs.on('connect', resolve)),
    ]);
    let leaked = false;
    theirs.on('notification:new', () => {
      leaked = true;
    });
    const event = waitForEvent(mine, 'notification:new');
    await notifyUsers(notice({ dedupKey: 'push-socket' }));
    const payload = await event;
    expect(payload).toMatchObject({
      type: 'ROUTE_INCIDENT',
      message: 'Incidencia en tu recorrido',
    });
    expect(payload.id).toBeTypeOf('number');
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(leaked).toBe(false);
    await flushDeliveries();
  });
});

describe('avisos en tiempo real al invitado', () => {
  it('el invitado recibe notification:new en su sala personal', async () => {
    const guest = await newGuest();
    const guestSessionId = guestIdOf(guest);
    const socket = connectSocket(guest);
    await new Promise((resolve) => socket.on('connect', resolve));
    const event = waitForEvent(socket, 'notification:new');
    await notifyGuests({
      guestSessionIds: [guestSessionId],
      type: 'STOP_NEXT',
      message: 'Tu paradero de destino es el siguiente.',
      relatedType: 'trip',
      relatedId: seedTrip.id,
      dedupKey: 'guest-socket-1',
    });
    const payload = await event;
    expect(payload).toMatchObject({ type: 'STOP_NEXT', relatedType: 'trip' });
    await flushDeliveries();
  });
});

describe('preferencias de avisos por rol (C29)', () => {
  it('informa qué avisos se pueden configurar y cuáles no', async () => {
    const passenger = await get('/api/v1/me/preferences', passengerTokens.one);
    expect(passenger.status).toBe(200);
    expect(passenger.body.configurableTypes).toEqual(
      expect.arrayContaining(['TRIP_ENDED_EARLY', 'TRIP_CANCELLED', 'ROUTE_INCIDENT']),
    );
    expect(passenger.body.configurableTypes).not.toContain('STOP_NEXT');
    expect(passenger.body.lockedTypes).toEqual(['STOP_NEXT']);

    const driver = await get('/api/v1/me/preferences', carolinaToken);
    expect(driver.body.configurableTypes).toEqual(
      expect.arrayContaining(['SHIFT_UPCOMING', 'ASSIGNMENT_CHANGED']),
    );
    expect(driver.body.configurableTypes).not.toContain('GPS_LOST');
    // Cada rol ve solo los avisos bloqueados que recibe.
    expect(driver.body.lockedTypes).toEqual(['GPS_LOST', 'VEHICLE_STATUS_CHANGED']);
  });

  it('crea las preferencias del admin sembrado al primer acceso', async () => {
    expect(await Preference.count({ where: { userId: adminUser.id } })).toBe(0);

    const res = await get('/api/v1/me/preferences', admin);
    expect(res.status).toBe(200);
    expect(res.body.configurableTypes).toEqual(['SHIFT_NOT_STARTED', 'NEW_INCIDENT']);
    expect(res.body.lockedTypes).toEqual(['VEHICLE_OUT_OF_SERVICE', 'LOCATION_STALE']);

    const saved = await put('/api/v1/me/preferences', admin, {
      theme: 'DARK',
      notificationsByType: { NEW_INCIDENT: false },
    });
    expect(saved.status).toBe(200);
    expect(await Preference.count({ where: { userId: adminUser.id } })).toBe(1);
  });

  it('rechaza los avisos bloqueados y los de otro rol', async () => {
    const locked = await put('/api/v1/me/preferences', passengerTokens.one, {
      theme: 'AUTO',
      notificationsByType: { STOP_NEXT: false },
    });
    expect(locked.status).toBe(400);
    expect(locked.body.error.details[0]).toMatchObject({
      path: 'notificationsByType.STOP_NEXT',
      message: 'Este aviso no se puede desactivar',
    });

    const foreign = await put('/api/v1/me/preferences', passengerTokens.one, {
      theme: 'AUTO',
      notificationsByType: { SHIFT_UPCOMING: false },
    });
    expect(foreign.status).toBe(400);
    expect(foreign.body.error.details[0].message).toBe('Tipo de aviso desconocido para tu rol');
  });

  it('acepta los avisos configurables de su rol', async () => {
    const response = await put('/api/v1/me/preferences', carolinaToken, {
      theme: 'AUTO',
      notificationsByType: { SHIFT_UPCOMING: false, ASSIGNMENT_CHANGED: true },
    });
    expect(response.status).toBe(200);
    expect(response.body.notificationsByType).toEqual({
      SHIFT_UPCOMING: false,
      ASSIGNMENT_CHANGED: true,
    });
  });
});

describe('avisos al pasajero por destino próximo (C52, C81)', () => {
  it('una solicitud que nace PRÓXIMA avisa una sola vez', async () => {
    const live = await createLiveTrip(vehicles[3]);
    const guest = await newGuest();
    const guestSessionId = guestIdOf(guest);
    const { request: created } = await linkAndRequest(
      guest,
      vehicles[3],
      stops[0].id,
      'clave-ntf-next-0001',
    );
    expect(created.status).toBe('NEXT');

    const notices = await noticesOf({ guestSessionId, type: 'STOP_NEXT' });
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({
      relatedType: 'trip',
      relatedId: live.trip.id,
      dedupKey: `STOP_NEXT:${created.id}`,
    });
    const line = await Line.findByPk(lineId);
    const stop = await Stop.findByPk(stops[0].id);
    expect(notices[0].message).toBe(`Tu próxima parada es ${stop.name} (línea ${line.code}).`);
  });

  it('al pasar ENVIADA a PRÓXIMA por el lote de GPS avisa al dueño y no se repite', async () => {
    const live = await createLiveTrip(vehicles[4]);
    const guest = await newGuest();
    const guestSessionId = guestIdOf(guest);
    await linkAndRequest(guest, vehicles[4], stops[2].id, 'clave-ntf-next-0002');
    expect(await noticesOf({ guestSessionId, type: 'STOP_NEXT' })).toHaveLength(0);

    const batch = (from, to) => [
      { ...from, accuracyM: 5, recordedAt: new Date(Date.now() - 5000).toISOString() },
      { ...to, accuracyM: 5, recordedAt: new Date().toISOString() },
    ];
    const toward = (a, b, t) => ({
      latitude: a.latitude + (b.latitude - a.latitude) * t,
      longitude: a.longitude + (b.longitude - a.longitude) * t,
    });
    // Supera el paradero 2: el 3 pasa a ser el siguiente.
    const first = await post(`/api/v1/driver/trips/${live.trip.id}/locations`, live.token, {
      locations: batch(stops[1], toward(stops[1], stops[2], 0.3)),
    });
    expect(first.status).toBe(200);
    const notices = await noticesOf({ guestSessionId, type: 'STOP_NEXT' });
    expect(notices).toHaveLength(1);
    expect(notices[0].relatedId).toBe(live.trip.id);

    const second = await post(`/api/v1/driver/trips/${live.trip.id}/locations`, live.token, {
      locations: batch(toward(stops[1], stops[2], 0.3), toward(stops[1], stops[2], 0.5)),
    });
    expect(second.status).toBe(200);
    expect(await noticesOf({ guestSessionId, type: 'STOP_NEXT' })).toHaveLength(1);
  });
});

describe('avisos al pasajero por fin o cancelación del viaje (C55, C60)', () => {
  it('el término anticipado avisa solo a quien tenía una solicitud abierta', async () => {
    const live = await createLiveTrip(vehicles[5]);
    const withRequest = await linkAndRequest(
      passengerTokens.one,
      vehicles[5],
      stops[stops.length - 1].id,
      'clave-ntf-early-0001',
    );
    const guest = await newGuest();
    const guestSessionId = guestIdOf(guest);
    await linkAndRequest(guest, vehicles[5]); // vinculado, sin solicitud

    const early = await post(`/api/v1/driver/trips/${live.trip.id}/finish`, live.token, {
      reasonNote: 'Falla mecánica en el vehículo',
    });
    expect(early.status).toBe(200);
    expect(early.body.endReason).toBe('EARLY_FINISH');

    const [notice] = await noticesOf({
      userId: passengers.one.id,
      type: 'TRIP_ENDED_EARLY',
      relatedId: live.trip.id,
    });
    expect(notice).toBeTruthy();
    expect(notice.message).toContain('finalizó antes de llegar a tu destino');
    expect(notice.payload.requestId).toBe(withRequest.request.id);
    expect(await noticesOf({ guestSessionId, type: 'TRIP_ENDED_EARLY' })).toHaveLength(0);
  });

  it('llegar al terminal no genera aviso', async () => {
    const live = await createLiveTrip(vehicles[6]);
    const guest = await newGuest();
    const guestSessionId = guestIdOf(guest);
    await linkAndRequest(guest, vehicles[6], stops[stops.length - 1].id, 'clave-ntf-term-0001');
    await TripStop.update(
      { passStatus: 'PASSED', passedAt: new Date() },
      { where: { tripId: live.trip.id } },
    );

    const finished = await post(`/api/v1/driver/trips/${live.trip.id}/finish`, live.token, {});
    expect(finished.status).toBe(200);
    expect(finished.body.endReason).toBe('TERMINAL_REACHED');
    expect(await noticesOf({ guestSessionId })).toHaveLength(0);
  });

  it('fuera de servicio con un viaje en curso avisa a los pasajeros con solicitud (C60)', async () => {
    const live = await createLiveTrip(vehicles[7]);
    const guest = await newGuest();
    const guestSessionId = guestIdOf(guest);
    await linkAndRequest(guest, vehicles[7], stops[stops.length - 1].id, 'clave-ntf-oos-00001');

    const response = await post(
      `/api/v1/driver/shifts/${live.shift.id}/vehicle-status`,
      live.token,
      {
        status: 'OUT_OF_SERVICE',
        reason: 'Falla grave del motor',
      },
    );
    expect(response.status).toBe(200);
    const notices = await noticesOf({ guestSessionId, type: 'TRIP_ENDED_EARLY' });
    expect(notices).toHaveLength(1);
    expect(notices[0].relatedId).toBe(live.trip.id);
    // El administrador recibe su propio aviso (VEH, Fase 6).
    expect(
      await Notification.count({ where: { userId: adminUser.id, type: 'VEHICLE_OUT_OF_SERVICE' } }),
    ).toBeGreaterThanOrEqual(1);
  });

  it('cancelar un viaje en curso avisa a los pasajeros con solicitud (C55)', async () => {
    const live = await createLiveTrip(vehicles[8]);
    const guest = await newGuest();
    const guestSessionId = guestIdOf(guest);
    await linkAndRequest(guest, vehicles[8], stops[stops.length - 1].id, 'clave-ntf-canc-0001');

    const response = await post(`/api/v1/admin/trips/${live.trip.id}/cancel`, admin);
    expect(response.status).toBe(200);
    const notices = await noticesOf({ guestSessionId, type: 'TRIP_CANCELLED' });
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({ relatedType: 'trip', relatedId: live.trip.id });
    expect(notices[0].message).toContain('Se canceló el viaje');
  });

  it('desvincularse no genera aviso', async () => {
    await createLiveTrip(vehicles[9]);
    const guest = await newGuest();
    const guestSessionId = guestIdOf(guest);
    const { linkageId } = await linkAndRequest(
      guest,
      vehicles[9],
      stops[stops.length - 1].id,
      'clave-ntf-unl-00001',
    );
    const response = await post(`/api/v1/links/${linkageId}/unlink`, guest);
    expect(response.status).toBe(200);
    expect(await noticesOf({ guestSessionId })).toHaveLength(0);
  });
});

describe('avisos de líneas favoritas (C67, C81, C86)', () => {
  let favoriteLine;

  beforeAll(async () => {
    favoriteLine = await Line.findByPk(lineId);
    await FavoriteLine.bulkCreate([
      { userId: passengers.one.id, lineId },
      { userId: passengers.disabled.id, lineId },
    ]);
    await User.update({ status: 'DISABLED' }, { where: { id: passengers.disabled.id } });
  });

  it('suspender avisa a los favoritos activos, con el motivo', async () => {
    const response = await post(`/api/v1/admin/lines/${lineId}/suspend`, admin, {
      reason: 'Obras de mantenimiento en la vía',
      expectedResumeAt: new Date(Date.now() + DAY).toISOString(),
    });
    expect(response.status).toBe(200);

    const mine = await noticesOf({ userId: passengers.one.id, type: 'FAVORITE_LINE_SUSPENDED' });
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ relatedType: 'line', relatedId: lineId });
    expect(mine[0].message).toContain(favoriteLine.code);
    expect(mine[0].message).toContain('Obras de mantenimiento en la vía');
    expect(mine[0].message).toContain('Reanudación estimada');
    // Sin favorito, o con la cuenta deshabilitada: no hay aviso.
    expect(
      await noticesOf({ userId: passengers.two.id, type: 'FAVORITE_LINE_SUSPENDED' }),
    ).toHaveLength(0);
    expect(await noticesOf({ userId: passengers.disabled.id })).toHaveLength(0);
  });

  it('reactivar avisa que la línea volvió a operar', async () => {
    const response = await post(`/api/v1/admin/lines/${lineId}/reactivate`, admin);
    expect(response.status).toBe(200);
    const notices = await noticesOf({
      userId: passengers.one.id,
      type: 'FAVORITE_LINE_REACTIVATED',
    });
    expect(notices).toHaveLength(1);
    expect(notices[0].message).toContain('volvió a operar');
  });

  it('una nueva suspensión genera un aviso nuevo (C86)', async () => {
    await post(`/api/v1/admin/lines/${lineId}/suspend`, admin, { reason: 'Paro de la locomoción' });
    const notices = await noticesOf({ userId: passengers.one.id, type: 'FAVORITE_LINE_SUSPENDED' });
    expect(notices).toHaveLength(2);
    expect(notices[1].message).not.toContain('Reanudación estimada');
    await post(`/api/v1/admin/lines/${lineId}/reactivate`, admin);
  });

  it('reactivar una línea desactivada no avisa: estaba oculta', async () => {
    const hidden = await Line.create({
      code: 'NTF9',
      name: 'Línea oculta',
      color: '#445566',
      status: 'INACTIVE',
      searchText: 'ntf9 linea oculta',
    });
    await FavoriteLine.create({ userId: passengers.two.id, lineId: hidden.id });
    const response = await post(`/api/v1/admin/lines/${hidden.id}/reactivate`, admin);
    expect(response.status).toBe(200);
    expect(
      await noticesOf({ userId: passengers.two.id, relatedType: 'line', relatedId: hidden.id }),
    ).toHaveLength(0);
  });
});

describe('avisos al conductor por el vehículo y su turno (NTF-02, C75)', () => {
  const tomorrowAt = (hour) => {
    const date = new Date(Date.now() + DAY);
    date.setHours(hour, 0, 0, 0);
    return date;
  };

  it('el cambio de estado del vehículo avisa a los conductores con turno en él', async () => {
    const response = await post(`/api/v1/admin/vehicles/${vehicles[0].id}/status`, admin, {
      status: 'MAINTENANCE',
      reason: 'Revisión de frenos programada',
    });
    expect(response.status).toBe(200);
    const [notice] = await noticesOf({ userId: carolina.id, type: 'VEHICLE_STATUS_CHANGED' });
    expect(notice).toBeTruthy();
    expect(notice.message).toContain(vehicles[0].identifier);
    expect(notice.message).toContain('en mantenimiento');
    expect(notice.message).toContain('Revisión de frenos programada');
    expect(notice.payload).toMatchObject({ fromStatus: 'OPERATIONAL', toStatus: 'MAINTENANCE' });
    const pedro = await User.findOne({ where: { email: 'pedro.soto@voybus.cl' } });
    expect(await noticesOf({ userId: pedro.id, type: 'VEHICLE_STATUS_CHANGED' })).toHaveLength(0);

    await post(`/api/v1/admin/vehicles/${vehicles[0].id}/status`, admin, { status: 'OPERATIONAL' });
    expect(await noticesOf({ userId: carolina.id, type: 'VEHICLE_STATUS_CHANGED' })).toHaveLength(
      2,
    );
  });

  it('editar un turno indica qué cambió y avisa al conductor que lo pierde', async () => {
    const first = await createUser({
      email: 'turno.primero@voybus.cl',
      name: 'Primera Titular',
      role: 'DRIVER',
      rut: '21000001-1',
    });
    const second = await createUser({
      email: 'turno.segundo@voybus.cl',
      name: 'Segunda Titular',
      role: 'DRIVER',
      rut: '21000002-2',
    });
    const created = await post('/api/v1/admin/shifts', admin, {
      driverId: first.id,
      vehicleId: vehicles[1].id,
      scheduledStart: tomorrowAt(8).toISOString(),
      scheduledEnd: tomorrowAt(12).toISOString(),
    });
    expect(created.status).toBe(201);
    const shiftId = created.body.id;
    const [assigned] = await noticesOf({ userId: first.id, type: 'ASSIGNMENT_CHANGED' });
    expect(assigned.message).toContain('turno asignado');
    expect(assigned.message).toContain(vehicles[1].identifier);

    // Cambian el vehículo y el horario.
    const edited = await put(`/api/v1/admin/shifts/${shiftId}`, admin, {
      vehicleId: vehicles[2].id,
      scheduledStart: tomorrowAt(9).toISOString(),
      scheduledEnd: tomorrowAt(13).toISOString(),
    });
    expect(edited.status).toBe(200);
    const notices = await noticesOf({ userId: first.id, type: 'ASSIGNMENT_CHANGED' });
    expect(notices).toHaveLength(2);
    const changes = notices[1].payload.changes;
    expect(changes.map((change) => change.field)).toEqual(['vehicle', 'schedule']);
    expect(changes[0]).toMatchObject({ from: vehicles[1].identifier, to: vehicles[2].identifier });
    expect(notices[1].message).toContain(`${vehicles[1].identifier} → ${vehicles[2].identifier}`);

    // Sin cambios reales no hay aviso.
    await put(`/api/v1/admin/shifts/${shiftId}`, admin, { vehicleId: vehicles[2].id });
    expect(await noticesOf({ userId: first.id, type: 'ASSIGNMENT_CHANGED' })).toHaveLength(2);

    // Cambia el conductor: el nuevo recibe el turno y el anterior se entera.
    const reassigned = await put(`/api/v1/admin/shifts/${shiftId}`, admin, { driverId: second.id });
    expect(reassigned.status).toBe(200);
    const [forSecond] = await noticesOf({ userId: second.id, type: 'ASSIGNMENT_CHANGED' });
    expect(forSecond.payload.changes[0]).toMatchObject({
      field: 'driver',
      from: 'Primera Titular',
      to: 'Segunda Titular',
    });
    const removed = (await noticesOf({ userId: first.id, type: 'ASSIGNMENT_CHANGED' })).at(-1);
    expect(removed.message).toContain('Te retiraron del turno');
    expect(removed.message).toContain('Segunda Titular');
  });

  it('editar un viaje indica qué información cambió', async () => {
    const driver = await createUser({
      email: 'viaje.titular@voybus.cl',
      name: 'Titular de Viajes',
      role: 'DRIVER',
      rut: '21000003-3',
    });
    const created = await post('/api/v1/admin/shifts', admin, {
      driverId: driver.id,
      vehicleId: vehicles[3].id,
      scheduledStart: tomorrowAt(14).toISOString(),
      scheduledEnd: tomorrowAt(20).toISOString(),
      trips: [{ routeId, scheduledStart: tomorrowAt(15).toISOString() }],
    });
    expect(created.status).toBe(201);
    const tripId = created.body.trips[0].id;

    const edited = await put(`/api/v1/admin/trips/${tripId}`, admin, {
      scheduledStart: tomorrowAt(16).toISOString(),
    });
    expect(edited.status).toBe(200);
    const notices = await noticesOf({ userId: driver.id, type: 'ASSIGNMENT_CHANGED' });
    const last = notices.at(-1);
    expect(last.payload.changes.map((change) => change.field)).toEqual(['start']);
    expect(last.message).toContain('hora de inicio');

    await put(`/api/v1/admin/trips/${tripId}`, admin, {
      scheduledStart: tomorrowAt(16).toISOString(),
    });
    expect(await noticesOf({ userId: driver.id, type: 'ASSIGNMENT_CHANGED' })).toHaveLength(
      notices.length,
    );
  });
});

describe('tareas programadas de aviso (C82 a C86, NTF-03)', () => {
  const driverShift = async (vehicle, { start, end, status = 'SCHEDULED' }) => {
    driverCounter += 1;
    const user = await createUser({
      email: `conductor.job${driverCounter}@voybus.cl`,
      name: `Conductor Job ${driverCounter}`,
      role: 'DRIVER',
      rut: `${22000000 + driverCounter}-${driverCounter % 10}`,
    });
    const shift = await Shift.create({
      driverId: user.id,
      vehicleId: vehicle.id,
      createdBy: adminUser.id,
      scheduledStart: start,
      scheduledEnd: end,
      status,
    });
    return { user, shift };
  };

  it('recuerda el turno 30 min antes, una sola vez (C83)', async () => {
    const now = new Date();
    const soon = await driverShift(vehicles[4], {
      start: new Date(now.getTime() + 20 * MIN),
      end: new Date(now.getTime() + 5 * 60 * MIN),
    });
    const later = await driverShift(vehicles[5], {
      start: new Date(now.getTime() + 2 * 60 * MIN),
      end: new Date(now.getTime() + 8 * 60 * MIN),
    });
    const running = await driverShift(vehicles[6], {
      start: new Date(now.getTime() + 10 * MIN),
      end: new Date(now.getTime() + 5 * 60 * MIN),
      status: 'IN_PROGRESS',
    });

    expect(await sendShiftReminders(now)).toBeGreaterThanOrEqual(1);
    const [reminder] = await noticesOf({ userId: soon.user.id, type: 'SHIFT_UPCOMING' });
    expect(reminder).toMatchObject({
      relatedType: 'shift',
      relatedId: soon.shift.id,
      dedupKey: `SHIFT_UPCOMING:${soon.shift.id}`,
    });
    expect(reminder.message).toContain(vehicles[4].identifier);
    expect(await noticesOf({ userId: later.user.id })).toHaveLength(0);
    expect(await noticesOf({ userId: running.user.id })).toHaveLength(0);

    await sendShiftReminders(new Date(now.getTime() + MIN));
    expect(await noticesOf({ userId: soon.user.id, type: 'SHIFT_UPCOMING' })).toHaveLength(1);
  });

  it('avisa al conductor y al admin cuando se pierde la ubicación, sin culpar a nadie', async () => {
    const now = new Date();
    const live = await createLiveTrip(vehicles[6], {
      lastLocationAt: new Date(now.getTime() - 3 * MIN),
    });
    const fresh = await createLiveTrip(vehicles[7], {
      lastLocationAt: new Date(now.getTime() - 20 * 1000),
    });

    await detectLostLocation(now);
    const [driverNotice] = await noticesOf({
      userId: live.user.id,
      type: 'GPS_LOST',
      relatedId: live.trip.id,
    });
    expect(driverNotice).toBeTruthy();
    expect(driverNotice.message).toContain('Revisa el GPS y la conexión');
    const [adminNotice] = await noticesOf({
      userId: adminUser.id,
      type: 'LOCATION_STALE',
      relatedId: live.trip.id,
    });
    expect(adminNotice.message).toContain('dejó de actualizar su ubicación');
    expect(adminNotice.message).not.toMatch(/incumpl|ausent/i);
    expect(adminNotice.payload.vehicleIdentifier).toBe(vehicles[6].identifier);
    expect(await noticesOf({ userId: fresh.user.id, type: 'GPS_LOST' })).toHaveLength(0);

    // Otra pasada del mismo episodio no repite el aviso (C84).
    await detectLostLocation(new Date(now.getTime() + 30 * 1000));
    expect(await noticesOf({ userId: live.user.id, type: 'GPS_LOST' })).toHaveLength(1);
    expect(
      await noticesOf({ userId: adminUser.id, type: 'LOCATION_STALE', relatedId: live.trip.id }),
    ).toHaveLength(1);
  });

  it('un episodio nuevo solo cuenta tras 60 s de señal estable (C84)', async () => {
    const now = new Date();
    const live = await createLiveTrip(vehicles[8], {
      lastLocationAt: new Date(now.getTime() - 3 * MIN),
    });
    await detectLostLocation(now);
    const [first] = await noticesOf({ userId: live.user.id, type: 'GPS_LOST' });
    const alertedAt = first.createdAt.getTime();

    // La señal vuelve solo 30 s y se corta otra vez: sigue siendo el mismo episodio.
    await Trip.update(
      { lastLocationAt: new Date(alertedAt + 30 * 1000) },
      { where: { id: live.trip.id } },
    );
    await detectLostLocation(new Date(alertedAt + 30 * 1000 + 3 * MIN));
    expect(await noticesOf({ userId: live.user.id, type: 'GPS_LOST' })).toHaveLength(1);

    // La señal se mantiene más de 60 s después del aviso y se pierde: episodio nuevo.
    await Trip.update(
      { lastLocationAt: new Date(alertedAt + 90 * 1000) },
      { where: { id: live.trip.id } },
    );
    await detectLostLocation(new Date(alertedAt + 90 * 1000 + 3 * MIN));
    expect(await noticesOf({ userId: live.user.id, type: 'GPS_LOST' })).toHaveLength(2);
    expect(
      await noticesOf({ userId: adminUser.id, type: 'LOCATION_STALE', relatedId: live.trip.id }),
    ).toHaveLength(2);
  });

  it('respeta lost_location_seconds de operation_settings (C04)', async () => {
    const now = new Date();
    const live = await createLiveTrip(vehicles[9], {
      lastLocationAt: new Date(now.getTime() - 90 * 1000),
    });
    await detectLostLocation(now); // 90 s < 120 s
    expect(await noticesOf({ userId: live.user.id, type: 'GPS_LOST' })).toHaveLength(0);

    const settings = await put('/api/v1/admin/operation-settings', admin, {
      staleLocationSeconds: 20,
      lostLocationSeconds: 60,
    });
    expect(settings.status).toBe(200);
    await detectLostLocation(now); // 90 s > 60 s
    expect(await noticesOf({ userId: live.user.id, type: 'GPS_LOST' })).toHaveLength(1);
    await put('/api/v1/admin/operation-settings', admin, {
      staleLocationSeconds: 30,
      lostLocationSeconds: 120,
    });
  });

  it('avisa al admin del turno que no comenzó dentro de la tolerancia (NTF-03)', async () => {
    const now = new Date();
    const late = await driverShift(vehicles[0], {
      start: new Date(now.getTime() - 10 * MIN),
      end: new Date(now.getTime() + 2 * 60 * MIN),
    });
    const inTolerance = await driverShift(vehicles[1], {
      start: new Date(now.getTime() - 2 * MIN),
      end: new Date(now.getTime() + 2 * 60 * MIN),
    });
    const started = await driverShift(vehicles[2], {
      start: new Date(now.getTime() - 10 * MIN),
      end: new Date(now.getTime() + 2 * 60 * MIN),
      status: 'IN_PROGRESS',
    });

    await detectShiftsNotStarted(now);
    const forShift = (shift) =>
      noticesOf({ userId: adminUser.id, type: 'SHIFT_NOT_STARTED', relatedId: shift.id });
    const [notice] = await forShift(late.shift);
    expect(notice.message).toContain(late.user.name);
    expect(notice.message).toContain('tolerancia de 5 min');
    expect(await forShift(inTolerance.shift)).toHaveLength(0);
    expect(await forShift(started.shift)).toHaveLength(0);

    await detectShiftsNotStarted(new Date(now.getTime() + MIN));
    expect(await forShift(late.shift)).toHaveLength(1);
  });

  it('borra los avisos de más de 90 días y conserva el resto (C82)', async () => {
    const make = async (dedupKey, ageDays) => {
      const notification = await Notification.create({
        userId: passengers.two.id,
        type: 'ROUTE_INCIDENT',
        message: dedupKey,
        payload: {},
        relatedType: 'line',
        relatedId: lineId,
        dedupKey,
      });
      await sequelize.query('UPDATE notifications SET created_at = ? WHERE id = ?', {
        replacements: [new Date(Date.now() - ageDays * DAY).toISOString(), notification.id],
      });
      return notification.id;
    };
    const old = await make('purge-old', 91);
    const recent = await make('purge-recent', 89);

    expect(await purgeOldNotifications(new Date())).toBeGreaterThanOrEqual(1);
    expect(await Notification.findByPk(old)).toBeNull();
    expect(await Notification.findByPk(recent)).toBeTruthy();
  });
});
