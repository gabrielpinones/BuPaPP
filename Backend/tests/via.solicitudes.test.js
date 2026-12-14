import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { sequelize, applySqlitePragmas } from '../src/db/connection.js';
import { createMigrator, createSeeder } from '../src/db/migrator.js';
import { createApp } from '../src/app.js';
import { clearRateLimits } from '../src/shared/rateLimit.js';
import { Notification, RouteStop, Stop, StopRequest, Trip } from '../src/db/models/index.js';

// Solicitudes de parada con escrituras concurrentes (auditoría): la clave de
// idempotencia es por vinculación y cancelar no pisa una solicitud que el GPS
// acaba de pasar a PRÓXIMA.

const app = createApp();
const agent = () => request(app);

let stops;
let trip;
let driverToken;

async function newGuest() {
  const response = await agent().post('/api/v1/guest/sessions').expect(201);
  return response.body.token;
}

function post(path, token, body, headers = {}) {
  return agent().post(path).set('Authorization', `Bearer ${token}`).set(headers).send(body);
}

async function newLinkage() {
  const guest = await newGuest();
  const created = await post('/api/v1/links', guest, { linkCode: 'VB-001', method: 'CODE' });
  expect(created.status).toBe(201);
  return { guest, linkageId: created.body.linkage.id };
}

const requestStop = (linkageId, guest, stopId, key) =>
  post(`/api/v1/links/${linkageId}/stop-requests`, guest, { stopId }, { 'Idempotency-Key': key });

beforeAll(async () => {
  await applySqlitePragmas(sequelize);
  await createMigrator(sequelize).up();
  await createSeeder(sequelize).up();

  trip = await Trip.findOne({ where: { status: 'IN_PROGRESS' }, order: [['id', 'ASC']] });
  const routeStops = await RouteStop.findAll({
    where: { routeId: trip.routeId },
    order: [['stopOrder', 'ASC']],
    include: [{ model: Stop, required: true }],
  });
  stops = routeStops.map((routeStop) => routeStop.Stop);

  const login = await agent()
    .post('/api/v1/auth/login')
    .send({ identifier: 'carolina.rojas@voybus.cl', password: process.env.ADMIN_SEED_PASSWORD });
  expect(login.status).toBe(200);
  driverToken = login.body.token;
});

beforeEach(() => {
  clearRateLimits();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await sequelize.close();
});

describe('clave de idempotencia por vinculación (C50)', () => {
  it('dos pasajeros con la misma clave crean cada uno su solicitud', async () => {
    const first = await newLinkage();
    const second = await newLinkage();

    const a = await requestStop(first.linkageId, first.guest, stops[2].id, 'clave-compartida-01');
    expect(a.status).toBe(201);
    const b = await requestStop(second.linkageId, second.guest, stops[2].id, 'clave-compartida-01');
    expect(b.status).toBe(201);
    expect(b.body.duplicated).toBe(false);
    expect(b.body.request.id).not.toBe(a.body.request.id);
  });

  it('un reintento simultáneo con la misma clave responde la solicitud ya creada', async () => {
    const { guest, linkageId } = await newLinkage();
    const create = StopRequest.create.bind(StopRequest);
    let winner;
    vi.spyOn(StopRequest, 'create').mockImplementationOnce(async (values) => {
      winner = await create(values);
      return create(values);
    });

    const response = await requestStop(linkageId, guest, stops[2].id, 'clave-reintento-01');
    expect(response.status).toBe(200);
    expect(response.body.duplicated).toBe(true);
    expect(response.body.request.id).toBe(winner.id);
    expect(await StopRequest.count({ where: { linkageId } })).toBe(1);
  });

  it('un reintento simultáneo con la misma clave y otro destino responde IDEMPOTENCY_MISMATCH', async () => {
    const { guest, linkageId } = await newLinkage();
    const create = StopRequest.create.bind(StopRequest);
    vi.spyOn(StopRequest, 'create').mockImplementationOnce(async (values) => {
      await create({ ...values, stopId: stops[3].id });
      return create(values);
    });

    const response = await requestStop(linkageId, guest, stops[2].id, 'clave-reintento-02');
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('IDEMPOTENCY_MISMATCH');
  });
});

describe('cancelar solicitud (C48)', () => {
  it('si el GPS la pasa a PRÓXIMA entre la lectura y la escritura, responde 409 y sigue PRÓXIMA', async () => {
    const { guest, linkageId } = await newLinkage();
    const created = await requestStop(linkageId, guest, stops[3].id, 'clave-cancelar-01');
    expect(created.status).toBe(201);
    expect(created.body.request.status).toBe('SENT');
    const requestId = created.body.request.id;

    const findOne = StopRequest.findOne.bind(StopRequest);
    vi.spyOn(StopRequest, 'findOne').mockImplementationOnce(async (options) => {
      const found = await findOne(options);
      await StopRequest.update({ status: 'NEXT' }, { where: { id: requestId } });
      return found;
    });

    const cancel = await post(
      `/api/v1/links/${linkageId}/stop-requests/${requestId}/cancel`,
      guest,
      {},
    );
    expect(cancel.status).toBe(409);
    expect(cancel.body.error.code).toBe('REQUEST_NOT_SENT');
    const stored = await StopRequest.findByPk(requestId);
    expect(stored.status).toBe('NEXT');
    expect(stored.closeReason).toBeNull();
  });
});

describe('lote de GPS y cancelación simultánea (ciclos de vida)', () => {
  const point = (stop, next, t = 0) => ({
    latitude: Number(stop.latitude) + (Number(next.latitude) - Number(stop.latitude)) * t,
    longitude: Number(stop.longitude) + (Number(next.longitude) - Number(stop.longitude)) * t,
  });
  const batch = (from, to, baseTime = Date.now()) =>
    post(`/api/v1/driver/trips/${trip.id}/locations`, driverToken, {
      locations: [
        { ...from, accuracyM: 5, recordedAt: new Date(baseTime).toISOString() },
        { ...to, accuracyM: 5, recordedAt: new Date(baseTime + 5000).toISOString() },
      ],
    });

  it('si el pasajero cancela entre la lectura y la escritura, el lote no la pasa a PRÓXIMA', async () => {
    const { guest, linkageId } = await newLinkage();
    const created = await requestStop(linkageId, guest, stops[1].id, 'clave-gps-cancelar-01');
    expect(created.status).toBe(201);
    expect(created.body.request.status).toBe('SENT');
    const requestId = created.body.request.id;

    const findAll = StopRequest.findAll.bind(StopRequest);
    let cancelled = false;
    vi.spyOn(StopRequest, 'findAll').mockImplementation(async (options) => {
      const found = await findAll(options);
      if (!cancelled && found.some((row) => row.id === requestId)) {
        cancelled = true;
        const cancel = await post(
          `/api/v1/links/${linkageId}/stop-requests/${requestId}/cancel`,
          guest,
          {},
        );
        expect(cancel.status).toBe(200);
      }
      return found;
    });
    try {
      // Supera P01: P02, el destino, pasa a ser el siguiente paradero.
      const first = await batch(point(stops[0], stops[1]), point(stops[0], stops[1], 0.5));
      expect(first.status).toBe(200);
      expect(cancelled).toBe(true);

      const stored = await StopRequest.findByPk(requestId);
      expect(stored.status).toBe('CLOSED');
      expect(stored.closeReason).toBe('CANCELLED_BY_PASSENGER');
      expect(await Notification.count({ where: { dedupKey: `STOP_NEXT:${requestId}` } })).toBe(0);
    } finally {
      vi.restoreAllMocks();
    }

    const another = await requestStop(linkageId, guest, stops[3].id, 'clave-gps-cancelar-02');
    expect(another.status).toBe(201);
    const second = await batch(
      point(stops[0], stops[1], 0.6),
      point(stops[0], stops[1], 0.7),
      Date.now() + 10000,
    );
    expect(second.status).toBe(200);
  });
});

describe('cierre de contexto con cambio de estado concurrente (ciclos de vida)', () => {
  it('si la solicitud pasa a PRÓXIMA entre la lectura y la escritura, igual queda CLOSED con el motivo del cierre', async () => {
    const { guest, linkageId } = await newLinkage();
    const created = await requestStop(linkageId, guest, stops[3].id, 'clave-cerrar-01');
    expect(created.status).toBe(201);
    expect(created.body.request.status).toBe('SENT');
    const requestId = created.body.request.id;

    const findAll = StopRequest.findAll.bind(StopRequest);
    vi.spyOn(StopRequest, 'findAll').mockImplementationOnce(async (options) => {
      const found = await findAll(options);
      await StopRequest.update(
        { status: 'NEXT' },
        { where: { id: requestId }, transaction: options.transaction },
      );
      return found;
    });

    const unlinked = await post(`/api/v1/links/${linkageId}/unlink`, guest, {});
    expect(unlinked.status).toBe(200);
    expect(unlinked.body).toMatchObject({ endReason: 'UNLINKED', closedRequests: 1 });

    const stored = await StopRequest.findByPk(requestId);
    expect(stored.status).toBe('CLOSED');
    expect(stored.closeReason).toBe('UNLINKED');
    expect(stored.closedAt).not.toBeNull();
  });
});
