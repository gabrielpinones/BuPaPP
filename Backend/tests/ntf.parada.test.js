import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { sequelize, applySqlitePragmas } from '../src/db/connection.js';
import { createMigrator, createSeeder } from '../src/db/migrator.js';
import { createApp } from '../src/app.js';
import { clearRateLimits } from '../src/shared/rateLimit.js';
import {
  Notification,
  PushToken,
  RouteStop,
  Shift,
  Stop,
  Trip,
  User,
} from '../src/db/models/index.js';
import { flushDeliveries, notifyDriverOfStopRequest } from '../src/modules/ntf/service.js';
import { setPushProvider } from '../src/modules/ntf/push.js';

// Push al conductor en segundo plano al pedir parada (C57).

const app = createApp();
const agent = () => request(app);

const DRIVER_PUSH_TOKEN = 'ExponentPushToken[ntf-parada-conductor]';

let pushReply = (messages) => messages.map(() => ({ status: 'ok' }));
const pushSend = vi.fn(async (messages) => pushReply(messages));

let driver;
let trip;
let stops;

async function newGuest() {
  const response = await agent().post('/api/v1/guest/sessions').expect(201);
  return response.body.token;
}

function post(path, token, body = {}, headers = {}) {
  return agent().post(path).set('Authorization', `Bearer ${token}`).set(headers).send(body);
}

async function newLinkage(linkCode = 'VB-001') {
  const guest = await newGuest();
  const created = await post('/api/v1/links', guest, { linkCode, method: 'CODE' });
  expect(created.status).toBe(201);
  return { guest, linkageId: created.body.linkage.id };
}

const requestStop = (linkageId, guest, stopId, key) =>
  post(`/api/v1/links/${linkageId}/stop-requests`, guest, { stopId }, { 'Idempotency-Key': key });

async function tripStopsOf(driverEmail) {
  const user = await User.findOne({ where: { email: driverEmail } });
  const shift = await Shift.findOne({ where: { driverId: user.id } });
  const activeTrip = await Trip.findOne({ where: { shiftId: shift.id, status: 'IN_PROGRESS' } });
  const rows = await RouteStop.findAll({
    where: { routeId: activeTrip.routeId },
    order: [['stopOrder', 'ASC']],
    include: [{ model: Stop, required: true }],
  });
  return { user, trip: activeTrip, stops: rows.map((row) => row.Stop) };
}

beforeAll(async () => {
  await applySqlitePragmas(sequelize);
  await createMigrator(sequelize).up();
  await createSeeder(sequelize).up();

  const seeded = await tripStopsOf('carolina.rojas@voybus.cl');
  driver = seeded.user;
  trip = seeded.trip;
  stops = seeded.stops;

  const login = await agent()
    .post('/api/v1/auth/login')
    .send({ identifier: driver.email, password: process.env.ADMIN_SEED_PASSWORD });
  expect(login.status).toBe(200);
  const registered = await post('/api/v1/push-tokens', login.body.token, {
    token: DRIVER_PUSH_TOKEN,
    platform: 'ANDROID',
  });
  expect(registered.status).toBe(201);

  setPushProvider({ send: pushSend });
});

beforeEach(() => {
  clearRateLimits();
  pushSend.mockClear();
  pushReply = (messages) => messages.map(() => ({ status: 'ok' }));
});

afterAll(async () => {
  await flushDeliveries();
  await sequelize.close();
});

describe('push de solicitud de parada al conductor (C57)', () => {
  let firstPassenger;

  it('envía push de prioridad alta con 1 solicitud y no crea fila Notification', async () => {
    firstPassenger = await newLinkage('VB-001');
    const target = stops[2];

    const response = await requestStop(
      firstPassenger.linkageId,
      firstPassenger.guest,
      target.id,
      'clave-parada-0001',
    );
    expect(response.status).toBe(201);
    await flushDeliveries();

    expect(pushSend).toHaveBeenCalledTimes(1);
    const [messages] = pushSend.mock.calls[0];
    expect(messages).toHaveLength(1);
    expect(messages[0]).toEqual({
      to: DRIVER_PUSH_TOKEN,
      title: 'VoyBus',
      body: `Nueva solicitud de parada en ${target.name} (1 solicitud).`,
      sound: 'default',
      priority: 'high',
      channelId: 'stop-alerts',
      data: { type: 'STOP_REQUESTED', relatedType: 'trip', relatedId: trip.id },
    });
    expect(await Notification.count({ where: { userId: driver.id } })).toBe(0);
  });

  it('no envía un segundo mensaje al reintentar con la misma Idempotency-Key', async () => {
    const retry = await requestStop(
      firstPassenger.linkageId,
      firstPassenger.guest,
      stops[2].id,
      'clave-parada-0001',
    );
    expect(retry.status).toBe(200);
    expect(retry.body.duplicated).toBe(true);
    await flushDeliveries();

    expect(pushSend).not.toHaveBeenCalled();
  });

  it('acumula el conteo cuando un segundo pasajero pide el mismo paradero', async () => {
    const secondPassenger = await newLinkage('VB-001');
    const target = stops[2];

    const response = await requestStop(
      secondPassenger.linkageId,
      secondPassenger.guest,
      target.id,
      'clave-parada-0002',
    );
    expect(response.status).toBe(201);
    await flushDeliveries();

    expect(pushSend).toHaveBeenCalledTimes(1);
    expect(pushSend.mock.calls[0][0][0].body).toBe(
      `Nueva solicitud de parada en ${target.name} (2 solicitudes).`,
    );
    expect(await Notification.count({ where: { userId: driver.id } })).toBe(0);
  });

  it('no llama al proveedor si el conductor no tiene tokens', async () => {
    const pedro = await tripStopsOf('pedro.soto@voybus.cl');
    const passenger = await newLinkage('VB-002');

    const response = await requestStop(
      passenger.linkageId,
      passenger.guest,
      pedro.stops[2].id,
      'clave-parada-0003',
    );
    expect(response.status).toBe(201);
    await flushDeliveries();

    expect(pushSend).not.toHaveBeenCalled();
  });

  it('no envía push si la cuenta del conductor no está ACTIVE', async () => {
    const ana = await tripStopsOf('ana.fuentes@voybus.cl');
    await PushToken.create({
      userId: ana.user.id,
      token: 'ExponentPushToken[ntf-parada-inactiva]',
      platform: 'ANDROID',
      lastSeenAt: new Date(),
    });
    await User.update({ status: 'DISABLED' }, { where: { id: ana.user.id } });

    try {
      const passenger = await newLinkage('VB-003');
      const response = await requestStop(
        passenger.linkageId,
        passenger.guest,
        ana.stops[2].id,
        'clave-parada-0004',
      );
      expect(response.status).toBe(201);
      await flushDeliveries();

      expect(pushSend).not.toHaveBeenCalled();
    } finally {
      await User.update({ status: 'ACTIVE' }, { where: { id: ana.user.id } });
    }
  });

  it('no envía push si la solicitud ya se cerró cuando corre la entrega', async () => {
    const stop = await Stop.findOne({ where: { code: 'P06' } });
    notifyDriverOfStopRequest({
      tripId: trip.id,
      stop: { id: stop.id, code: stop.code, name: stop.name },
    });
    await flushDeliveries();

    expect(pushSend).not.toHaveBeenCalled();
  });
});
