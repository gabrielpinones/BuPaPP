import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import http from 'node:http';
import bcrypt from 'bcrypt';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { Op } from 'sequelize';
import { io as ioClient } from 'socket.io-client';
import { sequelize, applySqlitePragmas } from '../src/db/connection.js';
import { createMigrator, createSeeder } from '../src/db/migrator.js';
import { createApp } from '../src/app.js';
import { attachRealtime } from '../src/realtime/index.js';
import { clearRateLimits } from '../src/shared/rateLimit.js';
import { uploadsRoot } from '../src/shared/uploads.js';
import { env } from '../src/config/env.js';
import {
  Driver,
  Linkage,
  Notification,
  Route,
  RouteStop,
  Shift,
  Stop,
  StopRequest,
  Trip,
  TripStop,
  User,
  Vehicle,
  VehicleStatusChange,
} from '../src/db/models/index.js';
import { BCRYPT_ROUNDS } from '../src/config/constants.js';
import { autoCloseTrips, markShiftsNotPerformed } from '../src/jobs/index.js';

// Suite del módulo VEH (VEH-01, VEH-03, C53 a C64): consultar e iniciar
// turnos registrando el estado del vehículo, iniciar y finalizar viajes en
// orden (C53) copiando paraderos y geometría (C65), término anticipado y en
// el terminal (C55), fuera de servicio con viaje en curso (C60), incidencias
// que avisan al admin (C61), atrasos y término anticipado contra la
// tolerancia (C62), justificación dentro de 24 h (C63), viajes no realizados
// (C64) y las tareas programadas del servidor.

const app = createApp();
const agent = () => request(app);

const MIN = 60000;
let tokens; // carolina, pedro, ana (turnos en curso del seed) y suplente (sin turnos)
let seedShift; // turno en curso de Carolina (vehículo V01 / VB-001, viaje en curso)
let seedTrip; // su viaje en curso
let seedStops; // paraderos ordenados del recorrido de ese viaje
let shiftA; // turno programado de Carolina (+10 min, +8 h) con viajes A1 y A2
let tripA1;
let tripA2;
let routeA;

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

function get(path, token) {
  return agent().get(path).set('Authorization', `Bearer ${token}`);
}

function post(path, token, body = {}, headers = {}) {
  return agent().post(path).set('Authorization', `Bearer ${token}`).set(headers).send(body);
}

function put(path, token, body = {}) {
  return agent().put(path).set('Authorization', `Bearer ${token}`).send(body);
}

async function newGuest() {
  const response = await agent().post('/api/v1/guest/sessions').expect(201);
  return response.body.token;
}

beforeAll(async () => {
  await applySqlitePragmas(sequelize);
  await createMigrator(sequelize).up();
  await createSeeder(sequelize).up();

  tokens = {
    carolina: await login('carolina.rojas@voybus.cl'),
    pedro: await login('pedro.soto@voybus.cl'),
    ana: await login('ana.fuentes@voybus.cl'),
  };

  const driverUser = async (email) => User.findOne({ where: { email } });
  const carolina = await driverUser('carolina.rojas@voybus.cl');
  const pedro = await driverUser('pedro.soto@voybus.cl');
  const ana = await driverUser('ana.fuentes@voybus.cl');
  const admin = await User.findOne({ where: { role: 'ADMIN' } });

  seedShift = await Shift.findOne({
    where: { driverId: carolina.id },
    include: [{ model: Vehicle, required: true }],
  });
  seedTrip = await Trip.findOne({ where: { shiftId: seedShift.id } });
  const seedRouteStops = await RouteStop.findAll({
    where: { routeId: seedTrip.routeId },
    order: [['stopOrder', 'ASC']],
    include: [{ model: Stop, required: true }],
  });
  seedStops = seedRouteStops.map((routeStop) => ({
    id: routeStop.Stop.id,
    code: routeStop.Stop.code,
  }));

  // Geometría de ejemplo para comprobar la copia al iniciar el viaje (C65).
  routeA = await Route.findByPk(seedTrip.routeId);
  await routeA.update({
    geometry: {
      type: 'LineString',
      coordinates: [
        [-70.39, -23.64],
        [-70.4, -23.65],
      ],
    },
  });

  const vehicles = await Vehicle.findAll({ order: [['identifier', 'ASC']] });
  const vehicle = (n) => vehicles[n - 1];

  // Turno programado de Carolina: iniciable ahora (empieza en +10 min,
  // ventana de 30 min) y con término previsto lejano (+8 h): terminarlo
  // antes de esa hora menos la tolerancia debe marcarlo endedEarly (C62).
  shiftA = await Shift.create({
    driverId: carolina.id,
    vehicleId: vehicle(4).id,
    createdBy: admin.id,
    scheduledStart: new Date(Date.now() + 10 * MIN),
    scheduledEnd: new Date(Date.now() + 8 * 60 * MIN),
    status: 'SCHEDULED',
  });
  tripA1 = await Trip.create({
    shiftId: shiftA.id,
    routeId: routeA.id,
    sequence: 1,
    scheduledStart: new Date(Date.now() + 10 * MIN),
    status: 'SCHEDULED',
  });
  tripA2 = await Trip.create({
    shiftId: shiftA.id,
    routeId: routeA.id,
    sequence: 2,
    scheduledStart: new Date(Date.now() + 40 * MIN),
    status: 'SCHEDULED',
  });

  // Turno que aún no alcanza su ventana de inicio (C53).
  await Shift.create({
    driverId: pedro.id,
    vehicleId: vehicle(6).id,
    createdBy: admin.id,
    scheduledStart: new Date(Date.now() + 60 * MIN),
    scheduledEnd: new Date(Date.now() + 9 * 60 * MIN),
    status: 'SCHEDULED',
  });

  // Turno viejo de Ana (terminó hace 25 h): la ventana de justificación
  // (24 h, C63) ya cerró y el job debe marcarlo NO_REALIZADO (C64).
  const shiftOld = await Shift.create({
    driverId: ana.id,
    vehicleId: vehicle(5).id,
    createdBy: admin.id,
    scheduledStart: new Date(Date.now() - 26 * 60 * MIN),
    scheduledEnd: new Date(Date.now() - 25 * 60 * MIN),
    status: 'SCHEDULED',
  });
  await Trip.create({
    shiftId: shiftOld.id,
    routeId: routeA.id,
    sequence: 1,
    scheduledStart: new Date(Date.now() - 26 * 60 * MIN),
    status: 'SCHEDULED',
  });

  // Turno de Pedro terminado hace 30 min: el job de NO_REALIZADO (1 h) aún
  // no lo alcanza.
  await Shift.create({
    driverId: pedro.id,
    vehicleId: vehicle(7).id,
    createdBy: admin.id,
    scheduledStart: new Date(Date.now() - 2 * 60 * MIN),
    scheduledEnd: new Date(Date.now() - 30 * MIN),
    status: 'SCHEDULED',
  });

  // Segundo viaje del turno en curso de Pedro: queda bloqueado cuando el
  // vehículo sale de servicio (C60).
  await Trip.create({
    shiftId: (await Shift.findOne({ where: { driverId: pedro.id, status: 'IN_PROGRESS' } })).id,
    routeId: routeA.id,
    sequence: 2,
    scheduledStart: new Date(Date.now() - 10 * MIN),
    status: 'SCHEDULED',
  });

  // Cuarto conductor, sin turnos: reportar una incidencia exige turno en curso.
  const suplente = await User.create({
    role: 'DRIVER',
    name: 'Conductora Suplente',
    email: 'suplente@voybus.cl',
    authProvider: 'EMAIL',
    passwordHash: await bcrypt.hash('Sup#Clave123', BCRYPT_ROUNDS),
    verifiedAt: new Date(),
    termsAcceptedAt: new Date(),
  });
  await Driver.create({ userId: suplente.id, rut: '11111111-1' });
  tokens.suplente = await login('suplente@voybus.cl', 'Sup#Clave123');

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

describe('consulta de turnos (VEH-01)', () => {
  it('lista los turnos propios con sus viajes', async () => {
    const response = await get('/api/v1/driver/shifts', tokens.carolina);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ page: 1, pageSize: 20 });
    expect(response.body.total).toBeGreaterThanOrEqual(2);
    const mine = response.body.items.find((shift) => shift.id === shiftA.id);
    expect(mine).toMatchObject({ status: 'SCHEDULED', endedEarly: false });
    expect(mine.vehicle.identifier).toBe('V04');
    expect(mine.trips.map((trip) => trip.sequence)).toEqual([1, 2]);
  });

  it('filtra por estado', async () => {
    const response = await get('/api/v1/driver/shifts?status=SCHEDULED', tokens.carolina);
    expect(response.status).toBe(200);
    expect(response.body.items.every((shift) => shift.status === 'SCHEDULED')).toBe(true);
  });

  it('no deja ver turnos ajenos', async () => {
    const foreign = await Shift.findOne({
      where: { driverId: (await User.findOne({ where: { email: 'pedro.soto@voybus.cl' } })).id },
    });
    const response = await get(`/api/v1/driver/shifts/${foreign.id}`, tokens.carolina);
    expect(response.status).toBe(404);
  });
});

describe('inicio de turno (VEH-03, C53, C58, C59)', () => {
  it('exige la descripción de al menos 10 caracteres con observaciones (C58)', async () => {
    const missing = await post(`/api/v1/driver/shifts/${shiftA.id}/start`, tokens.carolina, {
      vehicleStatus: 'OPERATIONAL_WITH_OBSERVATIONS',
    });
    expect(missing.status).toBe(400);
    const short = await post(`/api/v1/driver/shifts/${shiftA.id}/start`, tokens.carolina, {
      vehicleStatus: 'OPERATIONAL_WITH_OBSERVATIONS',
      reason: 'corta',
    });
    expect(short.status).toBe(400);
  });

  it('rechaza iniciar el turno con el vehículo fuera de servicio (C60)', async () => {
    const response = await post(`/api/v1/driver/shifts/${shiftA.id}/start`, tokens.carolina, {
      vehicleStatus: 'OUT_OF_SERVICE',
      reason: 'El motor no enciende en el terminal',
    });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('VEHICLE_NOT_OPERATIONAL');
  });

  it('no devuelve a operativo un vehículo en mantenimiento o fuera de servicio (C59)', async () => {
    const admin = await User.findOne({ where: { role: 'ADMIN' } });
    const suplente = await User.findOne({ where: { email: 'suplente@voybus.cl' } });
    // V08: ningún otro caso de esta suite lo usa.
    const blocked = await Vehicle.findOne({ where: { identifier: 'V08' } });
    const shift = await Shift.create({
      driverId: suplente.id,
      vehicleId: blocked.id,
      createdBy: admin.id,
      scheduledStart: new Date(Date.now() + 10 * MIN),
      scheduledEnd: new Date(Date.now() + 2 * 60 * MIN),
      status: 'SCHEDULED',
    });

    for (const status of ['MAINTENANCE', 'OUT_OF_SERVICE']) {
      await blocked.update({ status });
      for (const vehicleStatus of ['OPERATIONAL', 'OPERATIONAL_WITH_OBSERVATIONS']) {
        const response = await post(`/api/v1/driver/shifts/${shift.id}/start`, tokens.suplente, {
          vehicleStatus,
          reason: 'Todo quedó en orden para salir',
        });
        expect(response.status).toBe(409);
        expect(response.body.error.code).toBe('VEHICLE_NOT_OPERATIONAL');
      }
      await blocked.reload();
      expect(blocked.status).toBe(status);
    }
    await shift.reload();
    expect(shift.status).toBe('SCHEDULED');
    expect(await VehicleStatusChange.count({ where: { shiftId: shift.id } })).toBe(0);

    // Con el vehículo en «con observaciones» sí puede volver a operativo al iniciar.
    await blocked.update({ status: 'OPERATIONAL_WITH_OBSERVATIONS' });
    const ok = await post(`/api/v1/driver/shifts/${shift.id}/start`, tokens.suplente, {
      vehicleStatus: 'OPERATIONAL',
    });
    expect(ok.status).toBe(200);
    expect(ok.body.vehicle.status).toBe('OPERATIONAL');

    // Deja el turno y el vehículo como estaban para el resto de la suite.
    await post(`/api/v1/driver/shifts/${shift.id}/finish`, tokens.suplente);
  });

  it('rechaza iniciar antes de la ventana anticipada (C53)', async () => {
    const tooEarly = await Shift.findOne({
      where: {
        driverId: (await User.findOne({ where: { email: 'pedro.soto@voybus.cl' } })).id,
        status: 'SCHEDULED',
        scheduledStart: { [Op.gt]: new Date(Date.now() + 30 * MIN) },
      },
    });
    const response = await post(`/api/v1/driver/shifts/${tooEarly.id}/start`, tokens.pedro, {
      vehicleStatus: 'OPERATIONAL',
    });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('TOO_EARLY');
  });

  it('inicia el turno operativo y guarda el atraso de inicio (C62)', async () => {
    const response = await post(`/api/v1/driver/shifts/${shiftA.id}/start`, tokens.carolina, {
      vehicleStatus: 'OPERATIONAL',
    });
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('IN_PROGRESS');
    expect(response.body.actualStart).toBeTruthy();
    // Programado a +10 min e iniciado ahora: adelanto de ~10 min.
    expect(response.body.startDelayMin).toBeLessThanOrEqual(-9);
    expect(response.body.startDelayMin).toBeGreaterThanOrEqual(-11);
    expect(response.body.vehicle).toMatchObject({ identifier: 'V04', status: 'OPERATIONAL' });

    const change = await VehicleStatusChange.findOne({ where: { shiftId: shiftA.id } });
    expect(change).toMatchObject({ fromStatus: 'OPERATIONAL', toStatus: 'OPERATIONAL' });
  });

  it('rechaza iniciar un turno que no está programado', async () => {
    const response = await post(`/api/v1/driver/shifts/${shiftA.id}/start`, tokens.carolina, {
      vehicleStatus: 'OPERATIONAL',
    });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('SHIFT_NOT_SCHEDULED');
  });
});

describe('inicio de viaje (VEH-01, C53, C65)', () => {
  it('exige el orden asignado: no deja iniciar el segundo viaje primero (C53)', async () => {
    const response = await post(`/api/v1/driver/trips/${tripA2.id}/start`, tokens.carolina);
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('TRIP_OUT_OF_ORDER');
  });

  it('inicia el viaje, copia paraderos y geometría del recorrido (C65)', async () => {
    const response = await post(`/api/v1/driver/trips/${tripA1.id}/start`, tokens.carolina);
    expect(response.status).toBe(200);
    expect(response.body.trip).toMatchObject({ id: tripA1.id, status: 'IN_PROGRESS' });
    expect(response.body.trip.startDelayMin).toBeLessThanOrEqual(-9);
    const routeStopCount = await RouteStop.count({ where: { routeId: routeA.id } });
    expect(response.body.stops).toHaveLength(routeStopCount);
    expect(response.body.stops[0]).toMatchObject({ stopOrder: 1, passStatus: 'PENDING' });
    const fresh = await Trip.scope('withGeometry').findByPk(tripA1.id);
    expect(fresh.routeGeometry).toEqual(routeA.geometry);
  });

  it('solo un viaje del turno puede estar en curso (C53)', async () => {
    const response = await post(`/api/v1/driver/trips/${tripA2.id}/start`, tokens.carolina);
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('TRIP_ALREADY_IN_PROGRESS');
  });
});

describe('finalizar viaje (C55)', () => {
  it('no deja finalizar un viaje ajeno', async () => {
    const foreign = await Trip.findOne({
      where: {
        shiftId: (
          await Shift.findOne({
            where: {
              driverId: (await User.findOne({ where: { email: 'pedro.soto@voybus.cl' } })).id,
              status: 'IN_PROGRESS',
            },
          })
        ).id,
      },
    });
    const response = await post(`/api/v1/driver/trips/${foreign.id}/finish`, tokens.carolina, {});
    expect(response.status).toBe(404);
  });

  it('exige un motivo si el viaje no ha llegado al terminal (C55)', async () => {
    const response = await post(`/api/v1/driver/trips/${tripA1.id}/finish`, tokens.carolina, {});
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('TRIP_TERMINAL_NOT_REACHED');
  });

  it('termino anticipado: cierra vínculos y solicitudes y avisa por la sala', async () => {
    const guest = await newGuest();
    const linked = await post('/api/v1/links', guest, { linkCode: 'VB-001', method: 'QR' });
    expect(linked.status).toBe(201);
    expect(linked.body.linkage.tripId).toBe(seedTrip.id);
    const requested = await post(
      `/api/v1/links/${linked.body.linkage.id}/stop-requests`,
      guest,
      { stopId: seedStops[2].id },
      { 'Idempotency-Key': 'clave-veh-early-001' },
    );
    expect(requested.status).toBe(201);

    const socket = connectSocket(guest);
    await new Promise((resolve) => socket.on('connect', resolve));
    const ack = await new Promise((resolve) =>
      socket.emit('trip:subscribe', { tripId: seedTrip.id }, resolve),
    );
    expect(ack).toEqual({ ok: true });
    const event = waitForEvent(
      socket,
      'request:status',
      (payload) => payload.closeReason === 'TRIP_FINISHED',
    );

    const response = await post(`/api/v1/driver/trips/${seedTrip.id}/finish`, tokens.carolina, {
      reasonNote: 'Cierro el servicio por baja demanda de pasajeros',
    });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'FINISHED', endReason: 'EARLY_FINISH' });
    const payload = await event;
    expect(payload).toMatchObject({ status: 'CLOSED', closeReason: 'TRIP_FINISHED' });

    const linkage = await Linkage.findByPk(linked.body.linkage.id);
    expect(linkage).toMatchObject({ endReason: 'TRIP_FINISHED' });
    expect(linkage.unlinkedAt).toBeTruthy();
    const stopRequest = await StopRequest.findByPk(requested.body.request.id);
    expect(stopRequest).toMatchObject({ status: 'CLOSED', closeReason: 'TRIP_FINISHED' });
    socket.close();
  });

  it('finaliza con TERMINAL_REACHED cuando el último paradero está superado', async () => {
    const last = await TripStop.findOne({
      where: { tripId: tripA1.id },
      order: [['stopOrder', 'DESC']],
    });
    await last.update({ passStatus: 'PASSED', passedAt: new Date() });
    const response = await post(`/api/v1/driver/trips/${tripA1.id}/finish`, tokens.carolina, {});
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: 'FINISHED',
      endReason: 'TERMINAL_REACHED',
      reasonNote: null,
    });
    const fresh = await Trip.findByPk(tripA1.id);
    expect(fresh.arrivedTerminalAt).toBeTruthy();
  });
});

describe('estado del vehículo (C58, C59, C60)', () => {
  it('registra «con observaciones» con su descripción', async () => {
    const response = await post(
      `/api/v1/driver/shifts/${shiftA.id}/vehicle-status`,
      tokens.carolina,
      { status: 'OPERATIONAL_WITH_OBSERVATIONS', reason: 'Puerta trasera con ruido fuerte' },
    );
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ vehicleStatus: 'OPERATIONAL_WITH_OBSERVATIONS' });
    const vehicle = await Vehicle.findByPk(shiftA.vehicleId);
    expect(vehicle.status).toBe('OPERATIONAL_WITH_OBSERVATIONS');
    const change = await VehicleStatusChange.findOne({
      where: { shiftId: shiftA.id, toStatus: 'OPERATIONAL_WITH_OBSERVATIONS' },
    });
    expect(change).toMatchObject({
      fromStatus: 'OPERATIONAL',
      toStatus: 'OPERATIONAL_WITH_OBSERVATIONS',
    });
    expect(change.reason).toBe('Puerta trasera con ruido fuerte');
  });

  it('el conductor no puede volver a operativo ni poner mantenimiento (C59)', async () => {
    const operational = await post(
      `/api/v1/driver/shifts/${shiftA.id}/vehicle-status`,
      tokens.carolina,
      { status: 'OPERATIONAL', reason: 'Todo resuelto ahora sí' },
    );
    expect(operational.status).toBe(400);
    const maintenance = await post(
      `/api/v1/driver/shifts/${shiftA.id}/vehicle-status`,
      tokens.carolina,
      { status: 'MAINTENANCE', reason: 'Necesita revisión de taller' },
    );
    expect(maintenance.status).toBe(400);
  });

  it('fuera de servicio con viaje en curso: finaliza el viaje, bloquea los pendientes y avisa al admin (C60)', async () => {
    const pedroShift = await Shift.findOne({
      where: {
        driverId: (await User.findOne({ where: { email: 'pedro.soto@voybus.cl' } })).id,
        status: 'IN_PROGRESS',
      },
      include: [{ model: Vehicle, required: true }],
    });
    const pedroTrip = await Trip.findOne({
      where: { shiftId: pedroShift.id, status: 'IN_PROGRESS' },
    });
    const pending = await Trip.findOne({
      where: { shiftId: pedroShift.id, status: 'SCHEDULED' },
    });

    const pedroLineId = (await Route.findByPk(pedroTrip.routeId)).lineId;
    const guest = await newGuest();
    const socket = connectSocket(guest);
    await new Promise((resolve) => socket.on('connect', resolve));
    const ack = await new Promise((resolve) =>
      socket.emit('line:subscribe', { lineId: pedroLineId }, resolve),
    );
    expect(ack).toEqual({ ok: true });
    const ended = waitForEvent(socket, 'trip:ended', (payload) => payload.tripId === pedroTrip.id);

    const response = await post(
      `/api/v1/driver/shifts/${pedroShift.id}/vehicle-status`,
      tokens.pedro,
      { status: 'OUT_OF_SERVICE', reason: 'Falla mecánica grave en el motor' },
    );
    expect(response.status).toBe(200);
    expect(response.body.finishedTripId).toBe(pedroTrip.id);
    expect(response.body.closedRequests).toBe(0);

    const endedPayload = await ended;
    expect(endedPayload).toMatchObject({
      tripId: pedroTrip.id,
      lineId: pedroLineId,
      status: 'FINISHED',
      endReason: 'VEHICLE_OUT_OF_SERVICE',
    });
    expect(endedPayload.endedAt).toBeTruthy();
    socket.close();

    const finished = await Trip.findByPk(pedroTrip.id);
    expect(finished).toMatchObject({ status: 'FINISHED', endReason: 'VEHICLE_OUT_OF_SERVICE' });
    const vehicle = await Vehicle.findByPk(pedroShift.vehicleId);
    expect(vehicle.status).toBe('OUT_OF_SERVICE');

    const notice = await Notification.findOne({
      where: { type: 'VEHICLE_OUT_OF_SERVICE', relatedType: 'vehicle', relatedId: vehicle.id },
    });
    expect(notice).toBeTruthy();
    expect(notice.userId).toBeTruthy();

    // Los viajes pendientes quedan bloqueados mientras el vehículo no vuelva.
    const blocked = await post(`/api/v1/driver/trips/${pending.id}/start`, tokens.pedro);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('VEHICLE_NOT_OPERATIONAL');
  });

  it('con el vehículo fuera de servicio, el conductor no lo reactiva «con observaciones» (C59)', async () => {
    const pedro = await User.findOne({ where: { email: 'pedro.soto@voybus.cl' } });
    const pedroShift = await Shift.findOne({
      where: { driverId: pedro.id, status: 'IN_PROGRESS' },
    });
    const url = `/api/v1/driver/shifts/${pedroShift.id}/vehicle-status`;

    const revive = await post(url, tokens.pedro, {
      status: 'OPERATIONAL_WITH_OBSERVATIONS',
      reason: 'Ya quedó bien, puedo seguir',
    });
    expect(revive.status).toBe(409);
    expect(revive.body.error.code).toBe('VEHICLE_NOT_OPERATIONAL');
    expect((await Vehicle.findByPk(pedroShift.vehicleId)).status).toBe('OUT_OF_SERVICE');

    // Repetir el aviso de fuera de servicio (un reintento del cliente) no falla.
    const again = await post(url, tokens.pedro, {
      status: 'OUT_OF_SERVICE',
      reason: 'Sigue sin poder circular',
    });
    expect(again.status).toBe(200);
  });

  it('rechaza cerrar el turno con un viaje en curso', async () => {
    const anaShift = await Shift.findOne({
      where: {
        driverId: (await User.findOne({ where: { email: 'ana.fuentes@voybus.cl' } })).id,
        status: 'IN_PROGRESS',
      },
    });
    const response = await post(`/api/v1/driver/shifts/${anaShift.id}/finish`, tokens.ana);
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('TRIP_IN_PROGRESS');
  });
});

describe('finalizar turno y justificación (C62, C63, C64)', () => {
  it('finaliza el turno: cancela los viajes no iniciados y marca el término anticipado', async () => {
    const response = await post(`/api/v1/driver/shifts/${shiftA.id}/finish`, tokens.carolina);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'FINISHED', endedEarly: true });
    expect(response.body.cancelledTrips).toBe(1);
    const a2 = await Trip.findByPk(tripA2.id);
    expect(a2).toMatchObject({ status: 'CANCELLED', cancelReason: 'NOT_PERFORMED' });
  });

  it('guarda y expone la justificación del atraso (C63)', async () => {
    const response = await put(
      `/api/v1/driver/shifts/${shiftA.id}/justification`,
      tokens.carolina,
      {
        justification: 'Manifestación en el centro redujo la velocidad del servicio',
      },
    );
    expect(response.status).toBe(200);
    const detail = await get(`/api/v1/driver/shifts/${shiftA.id}`, tokens.carolina);
    expect(detail.body.justification).toContain('Manifestación');
  });

  it('rechaza la justificación fuera de la ventana de 24 h (C63)', async () => {
    const old = await Shift.findOne({
      where: {
        driverId: (await User.findOne({ where: { email: 'ana.fuentes@voybus.cl' } })).id,
        status: 'SCHEDULED',
      },
      order: [['scheduledStart', 'ASC']],
    });
    const response = await put(`/api/v1/driver/shifts/${old.id}/justification`, tokens.ana, {
      justification: 'Llegué tarde por tránsito pesado en la avenida',
    });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('JUSTIFICATION_WINDOW_CLOSED');
  });

  it('no deja justificar turnos ajenos', async () => {
    const old = await Shift.findOne({
      where: {
        driverId: (await User.findOne({ where: { email: 'ana.fuentes@voybus.cl' } })).id,
        status: 'SCHEDULED',
      },
      order: [['scheduledStart', 'ASC']],
    });
    const response = await put(`/api/v1/driver/shifts/${old.id}/justification`, tokens.carolina, {
      justification: 'Esto no es mi turno',
    });
    expect(response.status).toBe(404);
  });
});

describe('incidencias (VEH-03, C61)', () => {
  it('exige un turno en curso para reportar', async () => {
    const response = await agent()
      .post('/api/v1/driver/incidents')
      .set('Authorization', `Bearer ${tokens.suplente}`)
      .field('type', 'VEHICLE')
      .field('severity', 'LOW')
      .field('description', 'Sin turno activo');
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('NO_ACTIVE_SHIFT');
  });

  it('reporta la incidencia, la deja ABIERTA y avisa al admin (C61)', async () => {
    const before = await Notification.count({ where: { type: 'NEW_INCIDENT' } });
    const response = await agent()
      .post('/api/v1/driver/incidents')
      .set('Authorization', `Bearer ${tokens.ana}`)
      .field('type', 'ROUTE')
      .field('severity', 'HIGH')
      .field('description', 'Desvío por calle cerrada en el centro');
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ type: 'ROUTE', severity: 'HIGH', status: 'OPEN' });
    expect(response.body.tripId).toBeTruthy();
    const notices = await Notification.count({ where: { type: 'NEW_INCIDENT' } });
    expect(notices).toBe(before + 1);
    const notice = await Notification.findOne({
      where: { type: 'NEW_INCIDENT' },
      order: [['id', 'DESC']],
    });
    expect(notice).toMatchObject({ relatedType: 'incident', relatedId: response.body.id });
    expect(notice.message).toMatch(/^Nueva incidencia grave del recorrido en el bus \S+\.$/);
  });

  it('acepta la foto opcional (JPG/PNG, máximo 5 MB)', async () => {
    const photo = await sharp({
      create: { width: 200, height: 120, channels: 3, background: { r: 180, g: 40, b: 40 } },
    })
      .png()
      .toBuffer();
    const response = await agent()
      .post('/api/v1/driver/incidents')
      .set('Authorization', `Bearer ${tokens.ana}`)
      .field('type', 'VEHICLE')
      .field('severity', 'MEDIUM')
      .field('description', 'Parabrisas roto por piedra en la ruta')
      .attach('photo', photo, { filename: 'danio.png', contentType: 'image/png' });
    expect(response.status).toBe(201);
    const { photoUrl } = response.body;
    expect(photoUrl).toMatch(/^\/uploads\/incidents\/\d+\/[0-9a-f]{32}\.jpg$/);
    const filePath = path.join(uploadsRoot(), photoUrl.slice('/uploads/'.length));
    expect(fs.existsSync(filePath)).toBe(true);

    // La ven quien la reportó y los administradores; para el resto no existe.
    expect((await get(photoUrl, tokens.ana)).status).toBe(200);
    expect((await get(photoUrl, await login(env.ADMIN_SEED_EMAIL))).status).toBe(200);
    expect((await get(photoUrl, tokens.carolina)).status).toBe(404);
    expect((await get(photoUrl, await newGuest())).status).toBe(404);
    expect((await agent().get(photoUrl)).status).toBe(401);
    // El id de la incidencia no sirve para llegar a la foto.
    expect((await get(`/uploads/incidents/${response.body.id}.jpg`, tokens.ana)).status).toBe(404);
  });

  it('rechaza datos inválidos', async () => {
    const response = await agent()
      .post('/api/v1/driver/incidents')
      .set('Authorization', `Bearer ${tokens.ana}`)
      .field('type', 'VEHICLE')
      .field('severity', 'GRAVE')
      .field('description', 'Gravedad fuera de la lista');
    expect(response.status).toBe(400);
  });
});

describe('tareas programadas (C55, C64)', () => {
  it('cierra con AUTO_CLOSED los viajes que llevan más de 15 min en el terminal', async () => {
    const recent = await Trip.create({
      shiftId: seedShift.id,
      routeId: routeA.id,
      sequence: 8,
      scheduledStart: new Date(Date.now() - 40 * MIN),
      actualStart: new Date(Date.now() - 40 * MIN),
      status: 'IN_PROGRESS',
      arrivedTerminalAt: new Date(Date.now() - 20 * MIN),
    });
    const fresh = await Trip.create({
      shiftId: seedShift.id,
      routeId: routeA.id,
      sequence: 9,
      scheduledStart: new Date(Date.now() - 10 * MIN),
      actualStart: new Date(Date.now() - 10 * MIN),
      status: 'IN_PROGRESS',
      arrivedTerminalAt: new Date(Date.now() - 5 * MIN),
    });

    const closed = await autoCloseTrips();
    expect(closed).toBe(1);
    expect(await Trip.findByPk(recent.id)).toMatchObject({
      status: 'FINISHED',
      endReason: 'AUTO_CLOSED',
    });
    expect(await Trip.findByPk(fresh.id)).toMatchObject({ status: 'IN_PROGRESS' });
  });

  it('marca NO_REALIZADO el turno que nunca se inició, con sus viajes', async () => {
    const marked = await markShiftsNotPerformed();
    expect(marked).toBe(1);
    const old = await Shift.findOne({
      where: {
        driverId: (await User.findOne({ where: { email: 'ana.fuentes@voybus.cl' } })).id,
        status: 'NOT_PERFORMED',
      },
    });
    expect(old).toBeTruthy();
    const oldTrips = await Trip.findAll({ where: { shiftId: old.id } });
    expect(oldTrips).toHaveLength(1);
    expect(oldTrips[0]).toMatchObject({ status: 'CANCELLED', cancelReason: 'NOT_PERFORMED' });

    // El turno terminado hace 30 min aún no alcanza la hora de corte (C64).
    const recent = await Shift.findOne({
      where: {
        driverId: (await User.findOne({ where: { email: 'pedro.soto@voybus.cl' } })).id,
        status: 'SCHEDULED',
      },
      order: [['scheduledEnd', 'DESC']],
    });
    expect(recent).toBeTruthy();
  });
});

describe('llegada al terminal detectada por GPS (C55)', () => {
  it('fija arrivedTerminalAt al superar el último paradero y el job cierra a los 15 min', async () => {
    const trip = await Trip.create({
      shiftId: seedShift.id,
      routeId: routeA.id,
      sequence: 10,
      scheduledStart: new Date(Date.now() - 30 * MIN),
      actualStart: new Date(Date.now() - 30 * MIN),
      status: 'IN_PROGRESS',
    });
    const routeStops = await RouteStop.findAll({
      where: { routeId: routeA.id },
      order: [['stopOrder', 'ASC']],
      include: [{ model: Stop, required: true }],
    });
    const base = Date.now();
    const locations = routeStops.map((routeStop, index) => ({
      latitude: routeStop.Stop.latitude,
      longitude: routeStop.Stop.longitude,
      accuracyM: 5,
      recordedAt: new Date(base + index * 10000).toISOString(),
    }));
    const response = await post(`/api/v1/driver/trips/${trip.id}/locations`, tokens.carolina, {
      locations,
    });
    expect(response.status).toBe(200);
    expect(response.body.arrivedTerminal).toBe(true);

    const fresh = await Trip.findByPk(trip.id);
    expect(fresh.arrivedTerminalAt).toBeTruthy();

    // 20 min después, el cierre automático lo termina con AUTO_CLOSED.
    await autoCloseTrips(new Date(Date.now() + 20 * MIN));
    expect(await Trip.findByPk(trip.id)).toMatchObject({
      status: 'FINISHED',
      endReason: 'AUTO_CLOSED',
    });
  });
});

describe('transiciones simultáneas de turno y viaje (auditoría)', () => {
  it('iniciar un viaje y cerrar el turno a la vez nunca deja un viaje en curso bajo un turno terminado', async () => {
    const suplente = await User.findOne({ where: { email: 'suplente@voybus.cl' } });
    const admin = await User.findOne({ where: { role: 'ADMIN' } });
    const vehicle = (await Vehicle.findAll({ order: [['identifier', 'ASC']] }))[9];
    await vehicle.update({ status: 'OPERATIONAL' });

    let startWon = 0;
    let finishWon = 0;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const shift = await Shift.create({
        driverId: suplente.id,
        vehicleId: vehicle.id,
        createdBy: admin.id,
        scheduledStart: new Date(Date.now() - 5 * MIN),
        scheduledEnd: new Date(Date.now() + 8 * 60 * MIN),
        actualStart: new Date(Date.now() - 5 * MIN),
        status: 'IN_PROGRESS',
      });
      const trip = await Trip.create({
        shiftId: shift.id,
        routeId: routeA.id,
        sequence: 1,
        scheduledStart: new Date(Date.now() - MIN),
        status: 'SCHEDULED',
      });

      const [start, finish] = await Promise.all([
        post(`/api/v1/driver/trips/${trip.id}/start`, tokens.suplente),
        post(`/api/v1/driver/shifts/${shift.id}/finish`, tokens.suplente),
      ]);

      // Exactamente una de las dos gana; la otra recibe 409.
      expect([start.status, finish.status].sort()).toEqual([200, 409]);
      if (start.status === 200) startWon += 1;
      else finishWon += 1;
      const storedShift = await Shift.findByPk(shift.id);
      const storedTrip = await Trip.findByPk(trip.id);
      expect(storedShift.status === 'FINISHED' && storedTrip.status === 'IN_PROGRESS').toBe(false);
      if (storedShift.status === 'FINISHED') expect(storedTrip.status).toBe('CANCELLED');
      else expect(storedTrip.status).toBe('IN_PROGRESS');

      // Se deja el escenario limpio para la vuelta siguiente.
      await Trip.update({ status: 'FINISHED', actualEnd: new Date() }, { where: { id: trip.id } });
      await Shift.update(
        { status: 'FINISHED', actualEnd: new Date() },
        { where: { id: shift.id } },
      );
    }
    expect(startWon + finishWon).toBe(8);
  });

  it('finalizar un viaje dos veces a la vez cierra una sola vez', async () => {
    const suplente = await User.findOne({ where: { email: 'suplente@voybus.cl' } });
    const admin = await User.findOne({ where: { role: 'ADMIN' } });
    const vehicle = (await Vehicle.findAll({ order: [['identifier', 'ASC']] }))[9];
    const shift = await Shift.create({
      driverId: suplente.id,
      vehicleId: vehicle.id,
      createdBy: admin.id,
      scheduledStart: new Date(Date.now() - 5 * MIN),
      scheduledEnd: new Date(Date.now() + 8 * 60 * MIN),
      actualStart: new Date(Date.now() - 5 * MIN),
      status: 'IN_PROGRESS',
    });
    const trip = await Trip.create({
      shiftId: shift.id,
      routeId: routeA.id,
      sequence: 1,
      scheduledStart: new Date(Date.now() - MIN),
      actualStart: new Date(),
      status: 'IN_PROGRESS',
    });
    const finish = () =>
      post(`/api/v1/driver/trips/${trip.id}/finish`, tokens.suplente, {
        reasonNote: 'Fin anticipado',
      });
    const responses = await Promise.all([finish(), finish(), finish()]);
    expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
    expect(responses.filter((r) => r.status === 409)).toHaveLength(2);
  });
});
