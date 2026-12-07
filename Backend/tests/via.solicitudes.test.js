import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { sequelize, applySqlitePragmas } from '../src/db/connection.js';
import { createMigrator, createSeeder } from '../src/db/migrator.js';
import { createApp } from '../src/app.js';
import { clearRateLimits } from '../src/shared/rateLimit.js';
import { RouteStop, Stop, StopRequest, Trip } from '../src/db/models/index.js';

// Solicitudes de parada con escrituras concurrentes (auditoría): la clave de
// idempotencia es por vinculación.

const app = createApp();
const agent = () => request(app);

let stops;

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

  const trip = await Trip.findOne({ where: { status: 'IN_PROGRESS' }, order: [['id', 'ASC']] });
  const routeStops = await RouteStop.findAll({
    where: { routeId: trip.routeId },
    order: [['stopOrder', 'ASC']],
    include: [{ model: Stop, required: true }],
  });
  stops = routeStops.map((routeStop) => routeStop.Stop);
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
