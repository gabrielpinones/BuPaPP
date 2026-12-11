import { beforeAll, afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import http from 'node:http';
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
  Linkage,
  Notification,
  OperationSettings,
  Route,
  RouteStop,
  Shift,
  Stop,
  StopRequest,
  Trip,
  TripDeviation,
  TripStop,
  User,
  Vehicle,
  VehicleStatusChange,
  VerificationToken,
} from '../src/db/models/index.js';
import { BCRYPT_ROUNDS, ROUTE_DEVIATION, ROUTE_SCHEDULES_MAX } from '../src/config/constants.js';
import bcrypt from 'bcrypt';

// Suite del módulo ADM (ADM-01 a ADM-06): conductores y cuentas (C07, C13,
// C26, C71, C72), vehículos (C45, C59, C70), turnos y viajes (C55, C75, C76),
// red (C36, C40, C65–C69), incidencias y revisión (C61, C73, C80), métricas
// y configuración (C74, C78) y detección de desvíos en el lote de GPS.

// El correo se captura en memoria: el enlace de activación nunca viaja en la
// respuesta HTTP, así que la prueba lo lee del correo enviado.
const sentEmails = [];
vi.mock('../src/shared/mailer.js', () => ({
  sendVerificationCodeEmail: vi.fn(async (mail) => {
    sentEmails.push({ kind: 'verification', ...mail });
    return true;
  }),
  sendPasswordResetEmail: vi.fn(async (mail) => {
    sentEmails.push({ kind: 'passwordReset', ...mail });
    return true;
  }),
  sendDriverActivationEmail: vi.fn(async (mail) => {
    sentEmails.push({ kind: 'activation', ...mail });
    return true;
  }),
  sendMail: vi.fn(async (mail) => {
    sentEmails.push({ kind: 'raw', ...mail });
    return true;
  }),
}));

const app = createApp();
const agent = () => request(app);

const MIN = 60000;
let admin;
let tokens; // carolina, pedro, ana (turnos en curso del seed)
let drivers; // users carolina, pedro, ana
let vehicles; // V01..V10 ordenados
let seedTrip; // viaje en curso de Carolina (línea 1, sentido de ida)
let seedStops; // paraderos ordenados del recorrido de ese viaje
let secondTrip; // segundo viaje en curso en la misma línea (conductor «segundo», V06)
let passenger; // usuario pasajero con la línea 1 en favoritos
let freeLine; // línea creada en estas pruebas, sin recorridos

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

function patch(path, token, body = {}) {
  return agent().patch(path).set('Authorization', `Bearer ${token}`).send(body);
}

function del(path, token) {
  return agent().delete(path).set('Authorization', `Bearer ${token}`);
}

async function newGuest() {
  const response = await agent().post('/api/v1/guest/sessions').expect(201);
  return response.body.token;
}

const tomorrowAt = (hour, minute = 0) => {
  const date = new Date(Date.now() + 24 * 60 * MIN);
  date.setHours(hour, minute, 0, 0);
  return date;
};

beforeAll(async () => {
  await applySqlitePragmas(sequelize);
  await createMigrator(sequelize).up();
  await createSeeder(sequelize).up();

  admin = await login('admin@voybus.cl');
  tokens = {
    carolina: await login('carolina.rojas@voybus.cl'),
    pedro: await login('pedro.soto@voybus.cl'),
    ana: await login('ana.fuentes@voybus.cl'),
  };
  drivers = {
    carolina: await User.findOne({ where: { email: 'carolina.rojas@voybus.cl' } }),
    pedro: await User.findOne({ where: { email: 'pedro.soto@voybus.cl' } }),
    ana: await User.findOne({ where: { email: 'ana.fuentes@voybus.cl' } }),
  };
  vehicles = await Vehicle.findAll({ order: [['identifier', 'ASC']] });

  const carolinaShift = await Shift.findOne({ where: { driverId: drivers.carolina.id } });
  seedTrip = await Trip.findOne({ where: { shiftId: carolinaShift.id } });
  const routeStops = await RouteStop.findAll({
    where: { routeId: seedTrip.routeId },
    order: [['stopOrder', 'ASC']],
    include: [{ model: Stop, required: true }],
  });
  seedStops = routeStops.map((routeStop) => ({
    id: routeStop.Stop.id,
    code: routeStop.Stop.code,
    latitude: routeStop.Stop.latitude,
    longitude: routeStop.Stop.longitude,
  }));

  // Geometría del recorrido de Carolina para la detección de desvíos (C78).
  const routeGeometry = {
    type: 'LineString',
    coordinates: seedStops.map((stop) => [stop.longitude, stop.latitude]),
  };
  await Route.update(
    {
      geometry: routeGeometry,
      geometryStatus: 'READY',
    },
    { where: { id: seedTrip.routeId } },
  );
  await Trip.update({ routeGeometry }, { where: { id: seedTrip.id } });

  // Segundo viaje en curso en la MISMA línea, con un conductor propio y V06: así
  // la incidencia de Carolina tiene a otro conductor del recorrido que avisar
  // sin que el fixture solape turnos (C76) con los del seed.
  drivers.segundo = await User.create({
    role: 'DRIVER',
    name: 'Segundo Conductor',
    email: 'segundo.conductor@voybus.cl',
    authProvider: 'EMAIL',
    passwordHash: await bcrypt.hash('Seg#Clave123', BCRYPT_ROUNDS),
    verifiedAt: new Date(),
    termsAcceptedAt: new Date(),
  });
  await Driver.create({ userId: drivers.segundo.id, rut: '16789012-3' });
  const secondShift = await Shift.create({
    driverId: drivers.segundo.id,
    vehicleId: vehicles[5].id,
    createdBy: 1,
    scheduledStart: new Date(Date.now() - 60 * MIN),
    scheduledEnd: new Date(Date.now() + 6 * 60 * MIN),
    actualStart: new Date(Date.now() - 55 * MIN),
    status: 'IN_PROGRESS',
  });
  secondTrip = await Trip.create({
    shiftId: secondShift.id,
    routeId: seedTrip.routeId,
    sequence: 1,
    scheduledStart: new Date(Date.now() - 50 * MIN),
    actualStart: new Date(Date.now() - 50 * MIN),
    status: 'IN_PROGRESS',
    lastLatitude: seedStops[0].latitude,
    lastLongitude: seedStops[0].longitude,
    lastLocationAt: new Date(Date.now() - 30 * 1000),
  });
  await TripStop.bulkCreate(
    routeStops.map((routeStop) => ({
      tripId: secondTrip.id,
      stopId: routeStop.stopId,
      stopOrder: routeStop.stopOrder,
    })),
  );

  // Pasajero con la línea 1 en favoritos (C80).
  const line = await Route.findByPk(seedTrip.routeId);
  passenger = await User.create({
    role: 'PASSENGER',
    name: 'Pasajera Favorita',
    email: 'favorita@voybus.cl',
    authProvider: 'EMAIL',
    passwordHash: await bcrypt.hash('Fav#Clave123', BCRYPT_ROUNDS),
    verifiedAt: new Date(),
    termsAcceptedAt: new Date(),
  });
  await FavoriteLine.create({ userId: passenger.id, lineId: line.lineId });

  httpServer = http.createServer(app);
  attachRealtime(httpServer);
  await new Promise((resolve) => httpServer.listen(0, resolve));
  socketUrl = `http://127.0.0.1:${httpServer.address().port}`;
});

beforeEach(() => {
  clearRateLimits();
});

afterAll(async () => {
  for (const socket of sockets) socket.close();
  await new Promise((resolve) => httpServer.close(resolve));
  await sequelize.close();
});

describe('conductores y cuentas (ADM-02; C07, C13, C26, C71, C72)', () => {
  it('crea un conductor con enlace de activación de 72 h (C07)', async () => {
    const response = await post('/api/v1/admin/drivers', admin, {
      name: 'Nueva Conductora',
      email: 'nueva.conductora@voybus.cl',
      rut: '11222333-4',
      phone: '+56912345678',
    });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      name: 'Nueva Conductora',
      email: 'nueva.conductora@voybus.cl',
      rut: '11222333-4',
      accountStatus: 'ACTIVE',
    });
    expect(response.body.activationSent).toBe(true);
    expect(response.body).not.toHaveProperty('activationUrl');
    const mail = sentEmails.find(
      (entry) => entry.kind === 'activation' && entry.to === 'nueva.conductora@voybus.cl',
    );
    expect(mail.url).toContain('/activate?token=');
    const rawToken = new URL(mail.url).searchParams.get('token');
    expect(JSON.stringify(response.body)).not.toContain(rawToken);
    const user = await User.findOne({ where: { email: 'nueva.conductora@voybus.cl' } });
    expect(user.role).toBe('DRIVER');
    expect(user.passwordHash).toBeNull();
    const token = await VerificationToken.findOne({
      where: { userId: user.id },
      order: [['id', 'DESC']],
    });
    // created_at lo fija la BD un instante después de calcular expires_at.
    const lifetimeMs = token.expiresAt.getTime() - token.createdAt.getTime();
    expect(Math.abs(lifetimeMs - 72 * 60 * MIN)).toBeLessThan(1000);
  });

  it('reenvía el enlace de activación e invalida el anterior (C07)', async () => {
    const user = await User.findOne({ where: { email: 'nueva.conductora@voybus.cl' } });
    const before = sentEmails.filter(
      (entry) => entry.kind === 'activation' && entry.to === 'nueva.conductora@voybus.cl',
    );
    expect(before).toHaveLength(1);

    const response = await post(`/api/v1/admin/drivers/${user.id}/resend-activation`, admin);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ driverId: user.id, activationSent: true });
    expect(JSON.stringify(response.body)).not.toContain('token=');

    const after = sentEmails.filter(
      (entry) => entry.kind === 'activation' && entry.to === 'nueva.conductora@voybus.cl',
    );
    expect(after).toHaveLength(2);
    expect(after[1].url).not.toBe(after[0].url);
    const tokens = await VerificationToken.findAll({
      where: { userId: user.id, type: 'ACCOUNT_ACTIVATION' },
      order: [['id', 'ASC']],
    });
    expect(tokens).toHaveLength(2);
    expect(tokens[0].usedAt).toBeTruthy(); // el enlace anterior ya no sirve
    expect(tokens[1].usedAt).toBeNull();
    const lifetimeMs = tokens[1].expiresAt.getTime() - tokens[1].createdAt.getTime();
    expect(Math.abs(lifetimeMs - 72 * 60 * MIN)).toBeLessThan(1000);

    // El enlace anterior ya no activa la cuenta.
    const oldToken = new URL(after[0].url).searchParams.get('token');
    const stale = await agent()
      .post('/api/v1/auth/activate')
      .send({ token: oldToken, password: 'Vieja#Clave123', confirmPassword: 'Vieja#Clave123' });
    expect(stale.status).toBe(401);

    // El enlace nuevo activa la cuenta y el reenvío deja de aplicar.
    const rawToken = new URL(after[1].url).searchParams.get('token');
    const activated = await agent()
      .post('/api/v1/auth/activate')
      .send({ token: rawToken, password: 'Nueva#Clave123', confirmPassword: 'Nueva#Clave123' });
    expect(activated.status).toBe(200);
    const again = await post(`/api/v1/admin/drivers/${user.id}/resend-activation`, admin);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_ACTIVATED');
  });

  it('no reenvía la activación a una cuenta inexistente o deshabilitada (C07)', async () => {
    const missing = await post('/api/v1/admin/drivers/999999/resend-activation', admin);
    expect(missing.status).toBe(404);

    const pending = await post('/api/v1/admin/drivers', admin, {
      name: 'Pendiente Deshabilitado',
      email: 'pendiente@voybus.cl',
      rut: '19012345-6',
    });
    expect(pending.status).toBe(201);
    await User.update({ status: 'DISABLED' }, { where: { id: pending.body.driverId } });
    const disabled = await post(
      `/api/v1/admin/drivers/${pending.body.driverId}/resend-activation`,
      admin,
    );
    expect(disabled.status).toBe(409);
    expect(disabled.body.error.code).toBe('USER_DISABLED');

    const notAdmin = await post(
      `/api/v1/admin/drivers/${pending.body.driverId}/resend-activation`,
      tokens.carolina,
    );
    expect(notAdmin.status).toBe(403);
  });

  it('rechaza correo y RUT duplicados (C72)', async () => {
    const byEmail = await post('/api/v1/admin/drivers', admin, {
      name: 'Otra Conductora',
      email: 'nueva.conductora@voybus.cl',
      rut: '87654321-0',
    });
    expect(byEmail.status).toBe(409);
    const byRut = await post('/api/v1/admin/drivers', admin, {
      name: 'Otra Conductora',
      email: 'otra.conductora@voybus.cl',
      rut: '11222333-4',
    });
    expect(byRut.status).toBe(409);
  });

  it('rechaza un estado desconocido en los filtros con 400 (en PostgreSQL daba 500)', async () => {
    for (const path of ['/api/v1/admin/drivers?status=NOPE', '/api/v1/admin/shifts?status=NOPE']) {
      const response = await get(path, admin);
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }
    const valid = await get('/api/v1/admin/drivers?status=ACTIVE', admin);
    expect(valid.status).toBe(200);
  });

  it('lista conductores paginado y con su detalle', async () => {
    const list = await get('/api/v1/admin/drivers?page=1&pageSize=10', admin);
    expect(list.status).toBe(200);
    expect(list.body).toMatchObject({ page: 1, pageSize: 10 });
    expect(list.body.total).toBeGreaterThanOrEqual(4);
    const detail = await get(`/api/v1/admin/drivers/${drivers.carolina.id}`, admin);
    expect(detail.status).toBe(200);
    expect(detail.body.shifts.length).toBeGreaterThanOrEqual(1);
    const live = detail.body.shifts.find((shift) => shift.status === 'IN_PROGRESS');
    const vehicle = await Vehicle.findByPk(live.vehicleId);
    expect(live.vehicleIdentifier).toBe(vehicle.identifier);
    expect(live).not.toHaveProperty('Trips');
    expect(live).not.toHaveProperty('Vehicle');
    expect(typeof live.trips[0].lineCode).toBe('string');
    expect(['OUTBOUND', 'INBOUND']).toContain(live.trips[0].direction);
    expect(live.trips[0].status).toBeTruthy();
  });

  it('edita nombre y RUT de un conductor', async () => {
    const user = await User.findOne({ where: { email: 'nueva.conductora@voybus.cl' } });
    const response = await patch(`/api/v1/admin/drivers/${user.id}`, admin, {
      name: 'Conductora Editada',
      rut: '12345678-9',
    });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ name: 'Conductora Editada', rut: '12345678-9' });
  });

  it('no permite deshabilitarse a sí mismo', async () => {
    const me = await User.findOne({ where: { email: 'admin@voybus.cl' } });
    const response = await post(`/api/v1/admin/users/${me.id}/disable`, admin);
    expect(response.status).toBe(409);
  });

  it('no deshabilita a un conductor con un turno en curso, ni con force (C71)', async () => {
    const plain = await post(`/api/v1/admin/users/${drivers.carolina.id}/disable`, admin);
    expect(plain.status).toBe(409);
    expect(plain.body.error.code).toBe('ACTIVE_SHIFT');
    expect(plain.body.error.details.affected.length).toBeGreaterThanOrEqual(1);
    const forced = await post(
      `/api/v1/admin/users/${drivers.carolina.id}/disable?force=true`,
      admin,
    );
    expect(forced.status).toBe(409);
    expect(forced.body.error.code).toBe('ACTIVE_SHIFT');
    const user = await User.findByPk(drivers.carolina.id);
    expect(user.status).toBe('ACTIVE');
    const trip = await Trip.findByPk(seedTrip.id);
    expect(trip.status).toBe('IN_PROGRESS'); // los viajes en curso siguen (C66)
  });

  describe('conductor con turnos programados', () => {
    let scheduled; // conductor solo con un turno programado
    let scheduledToken;
    let scheduledTrip;

    beforeAll(async () => {
      scheduled = await User.create({
        role: 'DRIVER',
        name: 'Conductor Programado',
        email: 'programado@voybus.cl',
        authProvider: 'EMAIL',
        passwordHash: await bcrypt.hash('Prog#Clave123', BCRYPT_ROUNDS),
        verifiedAt: new Date(),
        termsAcceptedAt: new Date(),
      });
      await Driver.create({ userId: scheduled.id, rut: '17890123-4' });
      scheduledToken = await login('programado@voybus.cl', 'Prog#Clave123');
      const shift = await Shift.create({
        driverId: scheduled.id,
        vehicleId: vehicles[2].id,
        createdBy: 1,
        scheduledStart: tomorrowAt(1),
        scheduledEnd: tomorrowAt(3),
        status: 'SCHEDULED',
      });
      scheduledTrip = await Trip.create({
        shiftId: shift.id,
        routeId: seedTrip.routeId,
        sequence: 1,
        scheduledStart: tomorrowAt(1, 30),
        status: 'SCHEDULED',
      });
    });

    it('exige force y entrega la lista de turnos afectados (C71)', async () => {
      const response = await post(`/api/v1/admin/users/${scheduled.id}/disable`, admin);
      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe('SHIFTS_IN_PROGRESS');
      expect(response.body.error.details.affected).toHaveLength(1);
    });

    it('solo confirma con force=true: force=false u otro valor no cancela nada (C71)', async () => {
      for (const flag of ['false', '0', '1', 'si']) {
        const response = await post(
          `/api/v1/admin/users/${scheduled.id}/disable?force=${flag}`,
          admin,
        );
        expect(response.status).toBe(409);
        expect(response.body.error.code).toBe('SHIFTS_IN_PROGRESS');
      }
      expect((await User.findByPk(scheduled.id)).status).toBe('ACTIVE');
      expect((await Shift.findByPk(scheduledTrip.shiftId)).status).toBe('SCHEDULED');
      expect((await Trip.findByPk(scheduledTrip.id)).status).toBe('SCHEDULED');
    });

    it('con force cancela los turnos programados y revoca las sesiones (C26, C71)', async () => {
      const response = await post(`/api/v1/admin/users/${scheduled.id}/disable?force=true`, admin);
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ status: 'DISABLED', cancelledShifts: true });
      const trip = await Trip.findByPk(scheduledTrip.id);
      expect(trip).toMatchObject({ status: 'CANCELLED', cancelReason: 'FORCED_DEACTIVATION' });
      const shift = await Shift.findByPk(scheduledTrip.shiftId);
      expect(shift.status).toBe('CANCELLED');
      const denied = await get('/api/v1/driver/shifts', scheduledToken);
      expect(denied.status).toBe(401);
      const loginAgain = await agent()
        .post('/api/v1/auth/login')
        .send({ identifier: 'programado@voybus.cl', password: 'Prog#Clave123' });
      expect(loginAgain.status).toBe(403);
    });

    it('rehabilita la cuenta y puede volver a iniciar sesión', async () => {
      const response = await post(`/api/v1/admin/users/${scheduled.id}/enable`, admin);
      expect(response.status).toBe(200);
      const loginBack = await agent()
        .post('/api/v1/auth/login')
        .send({ identifier: 'programado@voybus.cl', password: 'Prog#Clave123' });
      expect(loginBack.status).toBe(200);
    });
  });

  it('restablece la verificación en dos pasos (C13)', async () => {
    const with2fa = await User.create({
      role: 'PASSENGER',
      name: 'Usuaria 2FA',
      email: 'dosfactores@voybus.cl',
      authProvider: 'EMAIL',
      passwordHash: await bcrypt.hash('Dos#Clave123', BCRYPT_ROUNDS),
      twoFactorEnabled: true,
      twoFactorSecret: 'secreto-cifrado',
      verifiedAt: new Date(),
      termsAcceptedAt: new Date(),
    });
    const response = await post(`/api/v1/admin/users/${with2fa.id}/reset-2fa`, admin);
    expect(response.status).toBe(200);
    const fresh = await User.findByPk(with2fa.id);
    expect(fresh.twoFactorEnabled).toBe(false);
    expect(fresh.twoFactorSecret).toBeNull();
    const again = await post(`/api/v1/admin/users/${with2fa.id}/reset-2fa`, admin);
    expect(again.status).toBe(409);
  });
});

describe('vehículos (ADM-02; C45, C59, C70, C71)', () => {
  it('crea un vehículo con link_code del QR (C45, C72)', async () => {
    const response = await post('/api/v1/admin/vehicles', admin, {
      identifier: 'V50',
      licensePlate: 'ab-cd-12',
      capacity: 25,
    });
    expect(response.status).toBe(201);
    expect(response.body.licensePlate).toBe('ABCD12');
    expect(response.body.linkCode).toMatch(/^VB-\d{6}$/);
  });

  it('rechaza número interno y patente duplicados (C72)', async () => {
    const byId = await post('/api/v1/admin/vehicles', admin, {
      identifier: 'V50',
      licensePlate: 'XXYY11',
      capacity: 20,
    });
    expect(byId.status).toBe(409);
    const byPlate = await post('/api/v1/admin/vehicles', admin, {
      identifier: 'V51',
      licensePlate: 'abcd12',
      capacity: 20,
    });
    expect(byPlate.status).toBe(409);
  });

  it('mide el largo de la patente ya normalizada (C72)', async () => {
    for (const [identifier, licensePlate] of [
      ['V52', '----'],
      ['V53', 'ab-c'],
    ]) {
      const response = await post('/api/v1/admin/vehicles', admin, {
        identifier,
        licensePlate,
        capacity: 20,
      });
      expect(response.status).toBe(400);
      expect(await Vehicle.findOne({ where: { identifier } })).toBeNull();
    }
    const longest = await post('/api/v1/admin/vehicles', admin, {
      identifier: 'V54',
      licensePlate: 'ab-cd-12-ab-cd-12',
      capacity: 20,
    });
    expect(longest.status).toBe(201);
    expect(longest.body.licensePlate).toBe('ABCD12ABCD12');
    const tooLong = await post('/api/v1/admin/vehicles', admin, {
      identifier: 'V55',
      licensePlate: 'ab-cd-12-ab-cd-123',
      capacity: 20,
    });
    expect(tooLong.status).toBe(400);
  });

  it('rechaza editar la patente a una que normalizada es muy corta (C72)', async () => {
    const vehicle = vehicles[8];
    const original = vehicle.licensePlate;
    for (const licensePlate of ['----', 'ab-c']) {
      const response = await patch(`/api/v1/admin/vehicles/${vehicle.id}`, admin, {
        licensePlate,
      });
      expect(response.status).toBe(400);
    }
    expect((await Vehicle.findByPk(vehicle.id)).licensePlate).toBe(original);
  });

  it('regenera el link_code sin afectar vínculos activos (C45)', async () => {
    const vehicle = vehicles[6];
    const before = vehicle.linkCode;
    const response = await post(`/api/v1/admin/vehicles/${vehicle.id}/regenerate-link-code`, admin);
    expect(response.status).toBe(200);
    expect(response.body.linkCode).toMatch(/^VB-\d{6}$/);
    expect(response.body.linkCode).not.toBe(before);
  });

  it('deshabilitar un vehículo con turnos exige force, que los cancela (C70, C71)', async () => {
    const shift = await Shift.create({
      driverId: drivers.ana.id,
      vehicleId: vehicles[7].id,
      createdBy: 1,
      scheduledStart: tomorrowAt(8),
      scheduledEnd: tomorrowAt(12),
      status: 'SCHEDULED',
    });
    await Trip.create({
      shiftId: shift.id,
      routeId: seedTrip.routeId,
      sequence: 1,
      scheduledStart: tomorrowAt(8, 30),
      status: 'SCHEDULED',
    });
    const blocked = await patch(`/api/v1/admin/vehicles/${vehicles[7].id}`, admin, {
      isEnabled: false,
    });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('SHIFTS_IN_PROGRESS');
    const forced = await patch(`/api/v1/admin/vehicles/${vehicles[7].id}?force=true`, admin, {
      isEnabled: false,
    });
    expect(forced.status).toBe(200);
    expect(forced.body.isEnabled).toBe(false);
    const cancelled = await Trip.findOne({ where: { shiftId: shift.id } });
    expect(cancelled).toMatchObject({ status: 'CANCELLED', cancelReason: 'FORCED_DEACTIVATION' });
    const notice = await Notification.findOne({
      where: { userId: drivers.ana.id, type: 'ASSIGNMENT_CHANGED', relatedId: shift.id },
    });
    expect(notice).toBeTruthy(); // C66: se avisa al conductor del turno cancelado
  });

  it('no deshabilita un vehículo con un turno en curso, ni con force (C71)', async () => {
    const plain = await patch(`/api/v1/admin/vehicles/${vehicles[0].id}`, admin, {
      isEnabled: false,
    });
    expect(plain.status).toBe(409);
    expect(plain.body.error.code).toBe('ACTIVE_SHIFT');
    const forced = await patch(`/api/v1/admin/vehicles/${vehicles[0].id}?force=true`, admin, {
      isEnabled: false,
    });
    expect(forced.status).toBe(409);
    expect(forced.body.error.code).toBe('ACTIVE_SHIFT');
    expect((await Vehicle.findByPk(vehicles[0].id)).isEnabled).toBe(true);
  });

  it('filtra la flota por habilitación y por estado (ADM-02)', async () => {
    const disabled = await get('/api/v1/admin/vehicles?isEnabled=false&pageSize=100', admin);
    expect(disabled.status).toBe(200);
    expect(disabled.body.items.every((entry) => entry.isEnabled === false)).toBe(true);
    expect(disabled.body.items.some((entry) => entry.id === vehicles[7].id)).toBe(true);

    const enabled = await get('/api/v1/admin/vehicles?isEnabled=true&pageSize=100', admin);
    expect(enabled.body.items.some((entry) => entry.id === vehicles[7].id)).toBe(false);

    const operational = await get('/api/v1/admin/vehicles?status=OPERATIONAL&pageSize=100', admin);
    expect(operational.body.items.every((entry) => entry.status === 'OPERATIONAL')).toBe(true);

    const invalid = await get('/api/v1/admin/vehicles?status=ROTO', admin);
    expect(invalid.status).toBe(400);
  });

  it('el admin pone un vehículo en mantenimiento y lo devuelve a operativo (C59)', async () => {
    const vehicle = vehicles[8];
    const toMaintenance = await post(`/api/v1/admin/vehicles/${vehicle.id}/status`, admin, {
      status: 'MAINTENANCE',
      reason: 'Cambio de aceite programado',
    });
    expect(toMaintenance.status).toBe(200);
    expect(toMaintenance.body.status).toBe('MAINTENANCE');
    const change = await VehicleStatusChange.findOne({
      where: { vehicleId: vehicle.id },
      order: [['changedAt', 'DESC']],
    });
    expect(change).toMatchObject({ fromStatus: 'OPERATIONAL', toStatus: 'MAINTENANCE' });
    const back = await post(`/api/v1/admin/vehicles/${vehicle.id}/status`, admin, {
      status: 'OPERATIONAL',
    });
    expect(back.status).toBe(200);
    expect(back.body.status).toBe('OPERATIONAL');
  });

  it('lista el historial de estados con fecha, responsable y motivo (ADM-02)', async () => {
    const me = await User.findOne({ where: { email: 'admin@voybus.cl' } });
    const response = await get(
      `/api/v1/admin/vehicles/${vehicles[8].id}/status-changes?pageSize=10`,
      admin,
    );
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ total: 2, page: 1, pageSize: 10 });
    const [latest, previous] = response.body.items;
    expect(latest).toMatchObject({ fromStatus: 'MAINTENANCE', toStatus: 'OPERATIONAL' });
    expect(previous).toMatchObject({
      fromStatus: 'OPERATIONAL',
      toStatus: 'MAINTENANCE',
      reason: 'Cambio de aceite programado',
      changedBy: { id: me.id, role: 'ADMIN' },
    });
    expect(previous.changedAt).toBeTruthy();

    const missing = await get('/api/v1/admin/vehicles/999999/status-changes', admin);
    expect(missing.status).toBe(404);
  });

  it('no devuelve a operativo un vehículo que ya es operativo (C59)', async () => {
    const response = await post(`/api/v1/admin/vehicles/${vehicles[9].id}/status`, admin, {
      status: 'OPERATIONAL',
    });
    expect(response.status).toBe(409);
  });
});

describe('turnos y viajes (ADM-01, ADM-03; C55, C75, C76)', () => {
  const shiftBody = (overrides = {}) => ({
    driverId: drivers.ana.id,
    vehicleId: vehicles[3].id,
    scheduledStart: tomorrowAt(8).toISOString(),
    scheduledEnd: tomorrowAt(12).toISOString(),
    ...overrides,
  });

  it('crea un turno con sus viajes y avisa al conductor (C75)', async () => {
    const response = await post(
      '/api/v1/admin/shifts',
      admin,
      shiftBody({
        trips: [
          {
            routeId: seedTrip.routeId,
            scheduledStart: tomorrowAt(8, 15).toISOString(),
            sequence: 1,
          },
          {
            routeId: seedTrip.routeId,
            scheduledStart: tomorrowAt(9, 0).toISOString(),
            sequence: 2,
          },
        ],
      }),
    );
    expect(response.status).toBe(201);
    expect(response.body.trips).toHaveLength(2);
    const notice = await Notification.findOne({
      where: { userId: drivers.ana.id, type: 'ASSIGNMENT_CHANGED' },
      order: [['id', 'DESC']],
    });
    expect(notice).toBeTruthy();
  });

  it('rechaza recorridos desactivados, de línea desactivada o con trazado fallido (ADM-01, C35, C67)', async () => {
    const line = await Line.create({
      code: 'ASG1',
      name: 'Línea de prueba',
      color: '#112233',
      searchText: 'asg1 linea de prueba',
    });
    const route = await Route.create({ lineId: line.id, direction: 'OUTBOUND' });
    const attempt = () =>
      post(
        '/api/v1/admin/shifts',
        admin,
        shiftBody({
          scheduledStart: tomorrowAt(4).toISOString(),
          scheduledEnd: tomorrowAt(6).toISOString(),
          trips: [{ routeId: route.id, scheduledStart: tomorrowAt(4, 10).toISOString() }],
        }),
      );

    await route.update({ isActive: false });
    const inactiveRoute = await attempt();
    expect(inactiveRoute.status).toBe(409);
    expect(inactiveRoute.body.error.code).toBe('ROUTE_INACTIVE');

    await route.update({ isActive: true });
    await line.update({ status: 'INACTIVE' });
    const inactiveLine = await attempt();
    expect(inactiveLine.status).toBe(409);
    expect(inactiveLine.body.error.code).toBe('LINE_INACTIVE');

    await line.update({ status: 'ACTIVE' });
    await route.update({ geometryStatus: 'FAILED' });
    const failedGeometry = await attempt();
    expect(failedGeometry.status).toBe(409);
    expect(failedGeometry.body.error.code).toBe('ROUTE_GEOMETRY_FAILED');

    // Una línea suspendida sí admite turnos (C67) y un trazado pendiente también.
    await line.update({ status: 'SUSPENDED' });
    await route.update({ geometryStatus: 'PENDING' });
    const suspended = await attempt();
    expect(suspended.status).toBe(201);
  });

  it('rechaza la superposición de turnos del conductor (C76)', async () => {
    const response = await post(
      '/api/v1/admin/shifts',
      admin,
      shiftBody({
        scheduledStart: tomorrowAt(10).toISOString(),
        scheduledEnd: tomorrowAt(14).toISOString(),
        vehicleId: vehicles[4].id,
      }),
    );
    expect(response.status).toBe(409);
  });

  it('rechaza la superposición del vehículo (C76)', async () => {
    const other = await User.findOne({ where: { email: 'nueva.conductora@voybus.cl' } });
    const response = await post(
      '/api/v1/admin/shifts',
      admin,
      shiftBody({
        driverId: other.id,
        scheduledStart: tomorrowAt(10).toISOString(),
        scheduledEnd: tomorrowAt(14).toISOString(),
      }),
    );
    expect(response.status).toBe(409);
  });

  it('rechaza asignar un vehículo no operativo (C59, C60)', async () => {
    await Vehicle.update({ status: 'OUT_OF_SERVICE' }, { where: { id: vehicles[4].id } });
    const response = await post(
      '/api/v1/admin/shifts',
      admin,
      shiftBody({
        vehicleId: vehicles[4].id,
      }),
    );
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('VEHICLE_NOT_OPERATIONAL');
    await Vehicle.update({ status: 'OPERATIONAL' }, { where: { id: vehicles[4].id } });
  });

  it('un turno en curso no se cancela (C75)', async () => {
    const inProgress = await Shift.findOne({ where: { driverId: drivers.pedro.id } });
    const response = await post(`/api/v1/admin/shifts/${inProgress.id}/cancel`, admin);
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('SHIFT_NOT_SCHEDULED');
  });

  it('cancela un turno programado y sus viajes quedan no realizados (C75)', async () => {
    const shift = await Shift.create({
      driverId: drivers.ana.id,
      vehicleId: vehicles[3].id,
      createdBy: 1,
      scheduledStart: tomorrowAt(14),
      scheduledEnd: tomorrowAt(18),
      status: 'SCHEDULED',
    });
    await Trip.create({
      shiftId: shift.id,
      routeId: seedTrip.routeId,
      sequence: 1,
      scheduledStart: tomorrowAt(14, 30),
      status: 'SCHEDULED',
    });
    const response = await post(`/api/v1/admin/shifts/${shift.id}/cancel`, admin);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'CANCELLED' });
    const trip = await Trip.findOne({ where: { shiftId: shift.id } });
    expect(trip).toMatchObject({ status: 'CANCELLED', cancelReason: 'NOT_PERFORMED' });
  });

  it('agrega un viaje dentro del horario y en orden (C75, C76)', async () => {
    const shift = await Shift.create({
      driverId: drivers.ana.id,
      vehicleId: vehicles[3].id,
      createdBy: 1,
      scheduledStart: tomorrowAt(18, 30),
      scheduledEnd: tomorrowAt(22),
      status: 'SCHEDULED',
    });
    const ok = await post(`/api/v1/admin/shifts/${shift.id}/trips`, admin, {
      routeId: seedTrip.routeId,
      scheduledStart: tomorrowAt(19).toISOString(),
    });
    expect(ok.status).toBe(201);
    expect(ok.body.sequence).toBe(1);

    const outside = await post(`/api/v1/admin/shifts/${shift.id}/trips`, admin, {
      routeId: seedTrip.routeId,
      scheduledStart: tomorrowAt(23).toISOString(),
    });
    expect(outside.status).toBe(409);
    expect(outside.body.error.code).toBe('INVALID_SCHEDULE');

    const duplicated = await post(`/api/v1/admin/shifts/${shift.id}/trips`, admin, {
      routeId: seedTrip.routeId,
      scheduledStart: tomorrowAt(20).toISOString(),
      sequence: 1,
    });
    expect(duplicated.status).toBe(409);
  });

  it('cambia el vehículo de un turno en curso (C75, C60)', async () => {
    const response = await post(`/api/v1/admin/shifts/${secondTrip.shiftId}/vehicle`, admin, {
      vehicleId: vehicles[6].id,
    });
    expect(response.status).toBe(200);
    expect(response.body.vehicle.id).toBe(vehicles[6].id);
    await post(`/api/v1/admin/shifts/${secondTrip.shiftId}/vehicle`, admin, {
      vehicleId: vehicles[5].id,
    });
  });

  it('cancela un viaje programado con motivo ADMIN (C55)', async () => {
    const scheduled = await Trip.findOne({
      where: { shiftId: secondTrip.shiftId, status: 'SCHEDULED' },
    });
    const trip = await Trip.create({
      shiftId: secondTrip.shiftId,
      routeId: seedTrip.routeId,
      sequence: 2,
      scheduledStart: new Date(Date.now() + 3 * 60 * MIN),
      status: 'SCHEDULED',
    });
    expect(scheduled).toBeNull();
    const response = await post(`/api/v1/admin/trips/${trip.id}/cancel`, admin);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'CANCELLED', cancelReason: 'ADMIN' });
  });

  it('cancelar un viaje en curso cierra su contexto VIA y avisa a la sala (C55)', async () => {
    const guest = await newGuest();
    const linked = await post('/api/v1/links', guest, { linkCode: 'VB-001', method: 'QR' });
    expect(linked.status).toBe(201);
    const requested = await post(
      `/api/v1/links/${linked.body.linkage.id}/stop-requests`,
      guest,
      { stopId: seedStops[seedStops.length - 1].id },
      { 'Idempotency-Key': 'clave-adm-cancel-001' },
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
      (payload) => payload.closeReason === 'TRIP_CANCELLED',
    );

    const response = await post(`/api/v1/admin/trips/${seedTrip.id}/cancel`, admin);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'CANCELLED', cancelReason: 'ADMIN' });
    const payload = await event;
    expect(payload).toMatchObject({ status: 'CLOSED', closeReason: 'TRIP_CANCELLED' });

    const linkage = await Linkage.findByPk(linked.body.linkage.id);
    expect(linkage).toMatchObject({ endReason: 'TRIP_CANCELLED' });
    expect(linkage.unlinkedAt).toBeTruthy();
    const stopRequest = await StopRequest.findByPk(requested.body.request.id);
    expect(stopRequest).toMatchObject({ status: 'CLOSED', closeReason: 'TRIP_CANCELLED' });
    socket.close();
    await Trip.update(
      { status: 'IN_PROGRESS', cancelReason: null, actualEnd: null },
      { where: { id: seedTrip.id } },
    );
  });
});

describe('red (ADM-01; C36, C40, C65–C69)', () => {
  it('crea una línea y rechaza el código duplicado', async () => {
    const created = await post('/api/v1/admin/lines', admin, {
      code: 'T1',
      name: 'Línea de prueba',
      color: '#a1b2c3',
    });
    expect(created.status).toBe(201);
    freeLine = created.body;
    const duplicated = await post('/api/v1/admin/lines', admin, {
      code: 'T1',
      name: 'Otra línea',
      color: '#c3b2a1',
    });
    expect(duplicated.status).toBe(409);
  });

  it('desactivar una línea con viajes futuros exige force y avisa (C66)', async () => {
    const line = await Route.findByPk(seedTrip.routeId);
    const blocked = await post(`/api/v1/admin/lines/${line.lineId}/deactivate`, admin);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('LINE_HAS_FUTURE_TRIPS');
    expect(blocked.body.error.details.affected.length).toBeGreaterThanOrEqual(1);

    const forced = await post(`/api/v1/admin/lines/${line.lineId}/deactivate?force=true`, admin);
    expect(forced.status).toBe(200);
    expect(forced.body.status).toBe('INACTIVE');
    const driverNotices = await Notification.count({
      where: { type: 'ASSIGNMENT_CHANGED', relatedType: 'line', relatedId: line.lineId },
    });
    expect(driverNotices).toBeGreaterThanOrEqual(1);
  });

  it('reactiva una línea desactivada (ADM-01)', async () => {
    const line = await Route.findByPk(seedTrip.routeId);
    const reactivated = await post(`/api/v1/admin/lines/${line.lineId}/reactivate`, admin);
    expect(reactivated.status).toBe(200);
    expect(reactivated.body.status).toBe('ACTIVE');
    const again = await post(`/api/v1/admin/lines/${line.lineId}/reactivate`, admin);
    expect(again.status).toBe(409);
  });

  it('crea paraderos y rechaza el código duplicado', async () => {
    const created = await post('/api/v1/admin/stops', admin, {
      code: 'PX1',
      name: 'Paradero de prueba',
      latitude: -23.65,
      longitude: -70.4,
    });
    expect(created.status).toBe(201);
    const duplicated = await post('/api/v1/admin/stops', admin, {
      code: 'PX1',
      name: 'Otro paradero',
      latitude: -23.66,
      longitude: -70.41,
    });
    expect(duplicated.status).toBe(409);
  });

  it('no desactiva un paradero que está en recorridos activos (C66, C40)', async () => {
    const response = await patch(`/api/v1/admin/stops/${seedStops[0].id}`, admin, {
      isActive: false,
    });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('STOP_IN_ACTIVE_ROUTES');
  });

  it('crea un recorrido de ida y rechaza el sentido duplicado (C68)', async () => {
    const stops = await Stop.findAll({ limit: 3, order: [['id', 'ASC']] });
    const schedules = [{ dayOfWeek: 1, startTime: '07:00', endTime: '22:00' }];
    const outboundStops = stops.map((stop) => ({ stopId: stop.id }));
    const created = await post('/api/v1/admin/routes', admin, {
      lineId: freeLine.id,
      direction: 'OUTBOUND',
      stops: outboundStops,
      schedules,
    });
    expect(created.status).toBe(201);
    expect(created.body.geometryStatus).toBe('PENDING'); // sin ORS en pruebas
    expect(created.body.stops).toHaveLength(3);

    const duplicated = await post('/api/v1/admin/routes', admin, {
      lineId: freeLine.id,
      direction: 'OUTBOUND',
      stops: outboundStops,
      schedules,
    });
    expect(duplicated.status).toBe(409);

    const repeated = await post('/api/v1/admin/routes', admin, {
      lineId: freeLine.id,
      direction: 'INBOUND',
      stops: [outboundStops[0], outboundStops[0]],
      schedules,
    });
    expect(repeated.status).toBe(400);

    const tooShort = await post('/api/v1/admin/routes', admin, {
      lineId: freeLine.id,
      direction: 'INBOUND',
      stops: [outboundStops[0]],
      schedules,
    });
    expect(tooShort.status).toBe(400);
  });

  it('valida que el horario del día termine después de empezar (C36)', async () => {
    const stops = await Stop.findAll({ limit: 2, order: [['id', 'ASC']] });
    const response = await post('/api/v1/admin/routes', admin, {
      lineId: freeLine.id,
      direction: 'INBOUND',
      stops: stops.map((stop) => ({ stopId: stop.id })),
      schedules: [{ dayOfWeek: 2, startTime: '22:00', endTime: '06:00' }],
    });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_SCHEDULE');
  });

  it('rechaza más horarios que días de la semana (C36)', async () => {
    const stops = await Stop.findAll({ limit: 2, order: [['id', 'ASC']] });
    const schedule = { dayOfWeek: 1, startTime: '07:00', endTime: '22:00' };
    const response = await post('/api/v1/admin/routes', admin, {
      lineId: freeLine.id,
      direction: 'INBOUND',
      stops: stops.map((stop) => ({ stopId: stop.id })),
      schedules: Array.from({ length: ROUTE_SCHEDULES_MAX + 1 }, () => schedule),
    });
    expect(response.status).toBe(400);
    expect(response.body.error.details.map((detail) => detail.path)).toContain('schedules');
  });

  it('editar los paraderos invalida la geometría guardada (C65)', async () => {
    const route = await Route.findOne({
      where: { lineId: freeLine.id, direction: 'OUTBOUND' },
    });
    await Route.update(
      {
        geometry: {
          type: 'LineString',
          coordinates: [
            [-70.4, -23.65],
            [-70.41, -23.66],
          ],
        },
        geometryStatus: 'READY',
        distanceM: 1500,
      },
      { where: { id: route.id } },
    );
    const stops = await Stop.findAll({ limit: 4, order: [['id', 'ASC']] });
    const response = await put(`/api/v1/admin/routes/${route.id}`, admin, {
      stops: stops.map((stop) => ({ stopId: stop.id })),
    });
    expect(response.status).toBe(200);
    expect(response.body.stops).toHaveLength(4);
    const fresh = await Route.scope('withGeometry').findByPk(route.id);
    expect(fresh.geometryStatus).toBe('PENDING');
    expect(fresh.geometry).toBeNull();
  });

  it('desactiva y reactiva un recorrido; con viajes futuros exige force (ADM-01, C66)', async () => {
    const route = await Route.findOne({ where: { lineId: freeLine.id, direction: 'OUTBOUND' } });
    const shift = await Shift.create({
      driverId: drivers.ana.id,
      vehicleId: vehicles[3].id,
      createdBy: 1,
      scheduledStart: tomorrowAt(2),
      scheduledEnd: tomorrowAt(3),
      status: 'SCHEDULED',
    });
    const trip = await Trip.create({
      shiftId: shift.id,
      routeId: route.id,
      sequence: 1,
      scheduledStart: tomorrowAt(2, 10),
      status: 'SCHEDULED',
    });

    const blocked = await post(`/api/v1/admin/routes/${route.id}/deactivate`, admin);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('ROUTE_HAS_FUTURE_TRIPS');
    expect(blocked.body.error.details.affected).toHaveLength(1);
    expect(blocked.body.error.details.affected[0].tripId).toBe(trip.id);

    const forced = await post(`/api/v1/admin/routes/${route.id}/deactivate?force=true`, admin);
    expect(forced.status).toBe(200);
    expect(forced.body).toMatchObject({ id: route.id, isActive: false });
    expect(await Trip.findByPk(trip.id)).toMatchObject({
      status: 'CANCELLED',
      cancelReason: 'FORCED_DEACTIVATION',
    });
    const notice = await Notification.findOne({
      where: { userId: drivers.ana.id, type: 'ASSIGNMENT_CHANGED', relatedId: freeLine.id },
    });
    expect(notice).toBeTruthy();
    const twice = await post(`/api/v1/admin/routes/${route.id}/deactivate`, admin);
    expect(twice.status).toBe(409);

    // Desactivado: no se asigna en turnos nuevos.
    const assign = await post('/api/v1/admin/shifts', admin, {
      driverId: drivers.pedro.id,
      vehicleId: vehicles[4].id,
      scheduledStart: tomorrowAt(20).toISOString(),
      scheduledEnd: tomorrowAt(21).toISOString(),
      trips: [{ routeId: route.id, scheduledStart: tomorrowAt(20, 10).toISOString() }],
    });
    expect(assign.status).toBe(409);
    expect(assign.body.error.code).toBe('ROUTE_INACTIVE');

    const reactivated = await post(`/api/v1/admin/routes/${route.id}/reactivate`, admin);
    expect(reactivated.status).toBe(200);
    expect(reactivated.body.isActive).toBe(true);
    const already = await post(`/api/v1/admin/routes/${route.id}/reactivate`, admin);
    expect(already.status).toBe(409);
  });

  it('solo elimina lo que nunca se usó (C69)', async () => {
    const usedRoute = await Route.findByPk(seedTrip.routeId);
    const busyLine = await post(`/api/v1/admin/lines/${usedRoute.lineId}/delete`, admin);
    expect([404, 409]).toContain(busyLine.status);

    const lineInUse = await del(`/api/v1/admin/lines/${usedRoute.lineId}`, admin);
    expect(lineInUse.status).toBe(409);
    expect(lineInUse.body.error.code).toBe('IN_USE');

    const stopInUse = await del(`/api/v1/admin/stops/${seedStops[0].id}`, admin);
    expect(stopInUse.status).toBe(409);
    expect(stopInUse.body.error.code).toBe('IN_USE');

    const routeInUse = await del(`/api/v1/admin/routes/${usedRoute.id}`, admin);
    expect(routeInUse.status).toBe(409);
    expect(routeInUse.body.error.code).toBe('IN_USE');

    const unusedLine = await post('/api/v1/admin/lines', admin, {
      code: 'DEL99',
      name: 'Línea a eliminar',
      color: '#AABBCC',
    });
    const removed = await del(`/api/v1/admin/lines/${unusedLine.body.id}`, admin);
    expect(removed.status).toBe(200);
  });

  it('desactiva un paradero que no está en recorridos activos (C40)', async () => {
    const orphan = await post('/api/v1/admin/stops', admin, {
      code: 'PX9',
      name: 'Paradero huérfano',
      latitude: -23.7,
      longitude: -70.42,
    });
    const response = await patch(`/api/v1/admin/stops/${orphan.body.id}`, admin, {
      isActive: false,
    });
    expect(response.status).toBe(200);
    expect(response.body.isActive).toBe(false);
  });
});

describe('incidencias y paraderos sin registro (ADM-04, ADM-05; C61, C73, C80)', () => {
  let incident;
  let inboundTrip; // viaje en curso en el sentido opuesto de la línea
  let adminUser;

  const createOpenIncident = (description) =>
    Incident.create({
      driverId: drivers.carolina.id,
      vehicleId: vehicles[0].id,
      tripId: null,
      type: 'VEHICLE',
      severity: 'LOW',
      description,
      reportedAt: new Date(),
    });

  async function expectReviewerInDetailAndList(incidentId, reviewer) {
    const detail = await get(`/api/v1/admin/incidents/${incidentId}`, admin);
    expect(detail.status).toBe(200);
    expect(detail.body).toMatchObject(reviewer);
    const list = await get('/api/v1/admin/incidents?pageSize=100', admin);
    expect(list.body.items.find((entry) => entry.id === incidentId)).toMatchObject(reviewer);
  }

  beforeAll(async () => {
    adminUser = await User.findOne({ where: { email: 'admin@voybus.cl' } });
    expect(adminUser.name).toBeTruthy();

    const response = await agent()
      .post('/api/v1/driver/incidents')
      .set('Authorization', `Bearer ${tokens.carolina}`)
      .field('type', 'ROUTE')
      .field('severity', 'HIGH')
      .field('description', 'Calle cerrada por obras en el centro');
    expect(response.status).toBe(201);
    incident = response.body;

    // Viaje en curso en el SENTIDO OPUESTO de la misma línea, con otro conductor
    // y V10: el escalamiento es por recorrido, así que no debe alcanzarlo (C61).
    const outbound = await Route.findByPk(seedTrip.routeId);
    const inbound = await Route.findOne({
      where: { lineId: outbound.lineId, direction: 'INBOUND' },
    });
    drivers.vuelta = await User.create({
      role: 'DRIVER',
      name: 'Conductor de Vuelta',
      email: 'vuelta.conductor@voybus.cl',
      authProvider: 'EMAIL',
      passwordHash: await bcrypt.hash('Vue#Clave123', BCRYPT_ROUNDS),
      verifiedAt: new Date(),
      termsAcceptedAt: new Date(),
    });
    await Driver.create({ userId: drivers.vuelta.id, rut: '18901234-5' });
    const inboundShift = await Shift.create({
      driverId: drivers.vuelta.id,
      vehicleId: vehicles[9].id,
      createdBy: 1,
      scheduledStart: new Date(Date.now() - 60 * MIN),
      scheduledEnd: new Date(Date.now() + 6 * 60 * MIN),
      actualStart: new Date(Date.now() - 55 * MIN),
      status: 'IN_PROGRESS',
    });
    inboundTrip = await Trip.create({
      shiftId: inboundShift.id,
      routeId: inbound.id,
      sequence: 1,
      scheduledStart: new Date(Date.now() - 50 * MIN),
      actualStart: new Date(Date.now() - 50 * MIN),
      status: 'IN_PROGRESS',
    });
  });

  it('lista incidencias con su línea y permite filtrar por estado', async () => {
    const list = await get('/api/v1/admin/incidents?status=OPEN', admin);
    expect(list.status).toBe(200);
    const mine = list.body.items.find((entry) => entry.id === incident.id);
    expect(mine).toMatchObject({ status: 'OPEN', severity: 'HIGH' });
    expect(mine.lineId).toBeTruthy();
    expect(mine.driverName).toBe(drivers.carolina.name);
    expect(mine.vehicleIdentifier).toBeTruthy();
    const detail = await get(`/api/v1/admin/incidents/${incident.id}`, admin);
    expect(detail.status).toBe(200);
    const vehicle = await Vehicle.findByPk(incident.vehicleId);
    expect(detail.body).toMatchObject({
      driverName: drivers.carolina.name,
      vehicleIdentifier: vehicle.identifier,
    });
  });

  it('una incidencia abierta no trae revisor en el detalle ni en el listado', async () => {
    const open = await createOpenIncident('Puerta trasera con holgura');
    await expectReviewerInDetailAndList(open.id, { reviewedBy: null, reviewerName: null });
  });

  it('revisar fija quién la revisó y el detalle y el listado lo confirman (C73)', async () => {
    const open = await createOpenIncident('Limpiaparabrisas sin escobilla');
    const reviewer = { reviewedBy: adminUser.id, reviewerName: adminUser.name };
    const response = await post(`/api/v1/admin/incidents/${open.id}/review`, admin);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject(reviewer);
    await expectReviewerInDetailAndList(open.id, reviewer);
  });

  it('resolver directo desde abierta también fija el revisor', async () => {
    const open = await createOpenIncident('Asiento del conductor flojo');
    const reviewer = { reviewedBy: adminUser.id, reviewerName: adminUser.name };
    const response = await post(`/api/v1/admin/incidents/${open.id}/resolve`, admin);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'RESOLVED', ...reviewer });
    await expectReviewerInDetailAndList(open.id, reviewer);
  });

  it('revisar guarda la nota y cambia ABIERTA a REVISADA (C73)', async () => {
    const response = await post(`/api/v1/admin/incidents/${incident.id}/review`, admin, {
      adminNote: 'Derivado a operaciones',
    });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: 'REVIEWED',
      adminNote: 'Derivado a operaciones',
    });
    expect(response.body.reviewedAt).toBeTruthy();
  });

  it('resuelve desde REVISADA (ciclo de vida)', async () => {
    const response = await post(`/api/v1/admin/incidents/${incident.id}/resolve`, admin);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'RESOLVED' });
    expect(response.body.resolvedAt).toBeTruthy();
  });

  it('escala a los conductores con viaje en curso en la línea, no al que reportó (C61)', async () => {
    const fresh = await agent()
      .post('/api/v1/driver/incidents')
      .set('Authorization', `Bearer ${tokens.carolina}`)
      .field('type', 'ROUTE')
      .field('severity', 'MEDIUM')
      .field('description', 'Manifestación corta una pista');
    expect(fresh.status).toBe(201);

    const response = await post(`/api/v1/admin/incidents/${fresh.body.id}/notify-drivers`, admin);
    expect(response.status).toBe(200);
    expect(response.body.driversNotifiedAt).toBeTruthy();
    expect(response.body.notifiedCount).toBe(1); // solo el segundo conductor
    const segundoNotice = await Notification.findOne({
      where: { userId: drivers.segundo.id, type: 'ROUTE_INCIDENT', relatedId: fresh.body.id },
    });
    expect(segundoNotice).toBeTruthy();
    expect(segundoNotice.message).toBe(
      'Incidencia moderada en tu recorrido: Manifestación corta una pista',
    );
    // El conductor del sentido opuesto no está en el mismo recorrido (C61).
    const vueltaNotice = await Notification.findOne({
      where: { userId: drivers.vuelta.id, type: 'ROUTE_INCIDENT', relatedId: fresh.body.id },
    });
    expect(vueltaNotice).toBeNull();
    const carolinaNotice = await Notification.findOne({
      where: { userId: drivers.carolina.id, type: 'ROUTE_INCIDENT', relatedId: fresh.body.id },
    });
    expect(carolinaNotice).toBeNull();
  });

  it('no escala una incidencia sin viaje asociado (C61)', async () => {
    const orphan = await Incident.create({
      driverId: drivers.carolina.id,
      vehicleId: vehicles[0].id,
      tripId: null,
      type: 'VEHICLE',
      severity: 'LOW',
      description: 'Ruido extraño reportado en patio',
      reportedAt: new Date(),
    });
    const response = await post(`/api/v1/admin/incidents/${orphan.id}/notify-drivers`, admin);
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('INCIDENT_WITHOUT_TRIP');
  });

  it('avisa a vinculados (usuarios e invitados) y a favoritos de la línea (C80)', async () => {
    const guest = await newGuest();
    const guestLink = await post('/api/v1/links', guest, { linkCode: 'VB-006', method: 'QR' });
    expect(guestLink.status).toBe(201);
    expect(guestLink.body.linkage.tripId).toBe(secondTrip.id);
    const userLink = await post('/api/v1/links', tokens.carolina, {
      linkCode: 'VB-006',
      method: 'CODE',
    });
    expect(userLink.status).toBe(201);
    // Un invitado vinculado al viaje del sentido opuesto queda fuera (C80).
    const otherGuest = await newGuest();
    const otherLink = await post('/api/v1/links', otherGuest, {
      linkCode: vehicles[9].linkCode,
      method: 'QR',
    });
    expect(otherLink.status).toBe(201);
    expect(otherLink.body.linkage.tripId).toBe(inboundTrip.id);

    const fresh = await agent()
      .post('/api/v1/driver/incidents')
      .set('Authorization', `Bearer ${tokens.carolina}`)
      .field('type', 'ROUTE')
      .field('severity', 'LOW')
      .field('description', 'Retraso leve por congestión');
    const response = await post(
      `/api/v1/admin/incidents/${fresh.body.id}/notify-passengers`,
      admin,
    );
    expect(response.status).toBe(200);
    expect(response.body.passengersNotifiedAt).toBeTruthy();
    // pasajero por favorito, carolina vinculada y el invitado vinculado
    expect(response.body.notifiedCount).toBe(3);

    const passengerNotice = await Notification.findOne({
      where: { userId: passenger.id, type: 'ROUTE_INCIDENT', relatedId: fresh.body.id },
    });
    expect(passengerNotice).toBeTruthy(); // favorito de la línea
    expect(passengerNotice.message).toMatch(
      /^Incidencia leve en la línea \S+: Retraso leve por congestión$/,
    );
    const linkedNotice = await Notification.findOne({
      where: { userId: drivers.carolina.id, type: 'ROUTE_INCIDENT', relatedId: fresh.body.id },
    });
    expect(linkedNotice).toBeTruthy(); // vinculado al segundo viaje en curso
    const otherRecord = await Linkage.findByPk(otherLink.body.linkage.id);
    const otherCount = await Notification.count({
      where: { guestSessionId: otherRecord.guestSessionId, relatedId: fresh.body.id },
    });
    expect(otherCount).toBe(0);
    const guestRecord = await Linkage.findByPk(guestLink.body.linkage.id);
    const guestCount = await Notification.count({
      where: { guestSessionId: guestRecord.guestSessionId, relatedId: fresh.body.id },
    });
    expect(guestCount).toBe(1);
  });

  it('sin pasajeros a quienes avisar responde 0 y no marca la fecha (C80)', async () => {
    // Un viaje programado de otra línea: sin vínculos en curso ni favoritos.
    const otherRoute = await Route.findOne({
      include: [{ model: Line, required: true, where: { code: '103' } }],
    });
    expect(await FavoriteLine.count({ where: { lineId: otherRoute.lineId } })).toBe(0);
    const shift = await Shift.findOne({ where: { status: 'IN_PROGRESS' } });
    const quietTrip = await Trip.create({
      shiftId: shift.id,
      routeId: otherRoute.id,
      sequence: 90,
      scheduledStart: new Date(Date.now() + 120 * MIN),
      status: 'SCHEDULED',
    });
    const quiet = await Incident.create({
      driverId: shift.driverId,
      vehicleId: shift.vehicleId,
      tripId: quietTrip.id,
      type: 'ROUTE',
      severity: 'LOW',
      description: 'Bache en la esquina',
      reportedAt: new Date(),
    });

    const response = await post(`/api/v1/admin/incidents/${quiet.id}/notify-passengers`, admin);
    expect(response.status).toBe(200);
    expect(response.body.notifiedCount).toBe(0);
    expect(response.body.passengersNotifiedAt).toBeNull();
    expect((await Incident.findByPk(quiet.id)).passengersNotifiedAt).toBeNull();
  });

  it('no avisa de una incidencia resuelta (409 INCIDENT_RESOLVED)', async () => {
    const resolved = await Incident.create({
      driverId: drivers.carolina.id,
      vehicleId: vehicles[0].id,
      tripId: secondTrip.id,
      type: 'ROUTE',
      severity: 'LOW',
      description: 'Desvío ya normalizado',
      status: 'RESOLVED',
      reportedAt: new Date(),
    });
    for (const path of ['notify-drivers', 'notify-passengers']) {
      const response = await post(`/api/v1/admin/incidents/${resolved.id}/${path}`, admin);
      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe('INCIDENT_RESOLVED');
    }
  });

  it('no repite el aviso a conductores ni a pasajeros (409 ALREADY_NOTIFIED)', async () => {
    const notified = await Incident.create({
      driverId: drivers.carolina.id,
      vehicleId: vehicles[0].id,
      tripId: secondTrip.id,
      type: 'ROUTE',
      severity: 'LOW',
      description: 'Tránsito lento en avenida',
      driversNotifiedAt: new Date(),
      passengersNotifiedAt: new Date(),
      reportedAt: new Date(),
    });
    for (const path of ['notify-drivers', 'notify-passengers']) {
      const response = await post(`/api/v1/admin/incidents/${notified.id}/${path}`, admin);
      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe('ALREADY_NOTIFIED');
    }
  });

  it('revisar una incidencia ya revisada o resolver dos veces responde 409', async () => {
    const reviewed = await Incident.create({
      driverId: drivers.carolina.id,
      vehicleId: vehicles[0].id,
      tripId: null,
      type: 'VEHICLE',
      severity: 'LOW',
      description: 'Espejo suelto',
      status: 'REVIEWED',
      reportedAt: new Date(),
    });
    const again = await post(`/api/v1/admin/incidents/${reviewed.id}/review`, admin);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('INCIDENT_NOT_OPEN');

    const first = await post(`/api/v1/admin/incidents/${reviewed.id}/resolve`, admin);
    expect(first.status).toBe(200);
    const second = await post(`/api/v1/admin/incidents/${reviewed.id}/resolve`, admin);
    expect(second.status).toBe(409);
  });

  it('resolver sin nota conserva la nota previa', async () => {
    const noted = await Incident.create({
      driverId: drivers.carolina.id,
      vehicleId: vehicles[0].id,
      tripId: null,
      type: 'VEHICLE',
      severity: 'LOW',
      description: 'Luz interior intermitente',
      status: 'REVIEWED',
      adminNote: 'Taller agendado',
      reportedAt: new Date(),
    });
    const response = await post(`/api/v1/admin/incidents/${noted.id}/resolve`, admin);
    expect(response.status).toBe(200);
    expect(response.body.adminNote).toBe('Taller agendado');
  });

  it('filtra por gravedad y tipo, y lista primero las abiertas (ADM-02)', async () => {
    const reviewed = await Incident.create({
      driverId: drivers.carolina.id,
      vehicleId: vehicles[0].id,
      tripId: null,
      type: 'VEHICLE',
      severity: 'MEDIUM',
      description: 'Revisión de frenos pendiente',
      status: 'REVIEWED',
      reportedAt: new Date(),
    });

    const high = await get('/api/v1/admin/incidents?severity=HIGH', admin);
    expect(high.status).toBe(200);
    expect(high.body.items.length).toBeGreaterThanOrEqual(1);
    expect(high.body.items.every((entry) => entry.severity === 'HIGH')).toBe(true);
    expect(high.body.items.some((entry) => entry.id === incident.id)).toBe(true);

    const vehicleType = await get('/api/v1/admin/incidents?type=VEHICLE', admin);
    expect(vehicleType.body.items.every((entry) => entry.type === 'VEHICLE')).toBe(true);
    expect(vehicleType.body.items.some((entry) => entry.id === reviewed.id)).toBe(true);

    const invalid = await get('/api/v1/admin/incidents?severity=BAJA', admin);
    expect(invalid.status).toBe(400);

    const all = await get('/api/v1/admin/incidents?pageSize=100', admin);
    const rank = { OPEN: 0, REVIEWED: 1, RESOLVED: 2 };
    const ranks = all.body.items.map((entry) => rank[entry.status]);
    expect(new Set(ranks).size).toBe(3); // hay incidencias en los tres estados
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });

  it('lista paraderos sin registro y los marca revisados con su revisor (C03)', async () => {
    const tripStop = await TripStop.findOne({
      where: { tripId: secondTrip.id, stopOrder: 2 },
    });
    await tripStop.update({ passStatus: 'UNREGISTERED' });

    const list = await get('/api/v1/admin/trip-stops/unregistered', admin);
    expect(list.status).toBe(200);
    const entry = list.body.items.find((item) => item.id === tripStop.id);
    expect(entry).toMatchObject({
      passStatus: 'UNREGISTERED',
      reviewedBy: null,
      reviewerName: null,
    });
    expect(entry.trip.driverName).toBeTruthy();

    const reviewed = await post(`/api/v1/admin/trip-stops/${tripStop.id}/review`, admin);
    expect(reviewed.status).toBe(200);
    const reviewer = { reviewedBy: adminUser.id, reviewerName: adminUser.name };
    expect(reviewed.body).toMatchObject({ passStatus: 'UNREGISTERED', ...reviewer });
    expect(reviewed.body.reviewedAt).toBeTruthy();
    const relisted = await get('/api/v1/admin/trip-stops/unregistered', admin);
    expect(relisted.body.items.find((item) => item.id === tripStop.id)).toMatchObject(reviewer);
    const again = await post(`/api/v1/admin/trip-stops/${tripStop.id}/review`, admin);
    expect(again.status).toBe(409); // ya revisado: sigue sin registro
  });

  describe('orden de la lista de paraderos sin registro', () => {
    let reviewedStop;
    let pendingStop;

    beforeEach(async () => {
      const stops = await TripStop.findAll({
        where: { tripId: secondTrip.id },
        order: [['stopOrder', 'ASC']],
      });
      [reviewedStop, pendingStop] = [stops[0], stops[2]];
      await reviewedStop.update({
        passStatus: 'UNREGISTERED',
        reviewedAt: new Date('2026-01-01T10:00:00Z'),
      });
      await pendingStop.update({ passStatus: 'UNREGISTERED', reviewedAt: null });
    });

    it('lista primero los sin revisar', async () => {
      const list = await get('/api/v1/admin/trip-stops/unregistered?pageSize=100', admin);
      expect(list.status).toBe(200);
      const ids = list.body.items.map((item) => item.id);
      expect(ids).toContain(reviewedStop.id);
      expect(ids.indexOf(pendingStop.id)).toBeLessThan(ids.indexOf(reviewedStop.id));
    });

    it('pide NULLS FIRST en el SQL para que PostgreSQL ponga primero los sin revisar', async () => {
      const queries = [];
      const previous = sequelize.options.logging;
      sequelize.options.logging = (sql) => queries.push(String(sql));
      try {
        const list = await get('/api/v1/admin/trip-stops/unregistered', admin);
        expect(list.status).toBe(200);
      } finally {
        sequelize.options.logging = previous;
      }
      // Sequelize emite el alias del atributo (reviewedAt), no la columna reviewed_at.
      expect(queries.some((sql) => /reviewed_?at["`]?\s+ASC NULLS FIRST/i.test(sql))).toBe(true);
    });
  });
});

describe('monitoreo de un vehículo (ADM-04)', () => {
  let linkageId;

  beforeAll(async () => {
    // Un invitado vinculado al viaje de Carolina con una solicitud abierta.
    const guest = await newGuest();
    const linked = await post('/api/v1/links', guest, { linkCode: 'VB-001', method: 'QR' });
    expect(linked.status).toBe(201);
    linkageId = linked.body.linkage.id;
    const requested = await post(
      `/api/v1/links/${linkageId}/stop-requests`,
      guest,
      { stopId: seedStops[seedStops.length - 1].id },
      { 'Idempotency-Key': 'clave-adm-monitor-001' },
    );
    expect(requested.status).toBe(201);
  });

  it('entrega conductor, turno, línea, ubicación, vehículo, solicitudes e incidencias', async () => {
    const response = await get(`/api/v1/admin/live/trips/${seedTrip.id}`, admin);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      tripId: seedTrip.id,
      direction: 'OUTBOUND',
      driver: { id: drivers.carolina.id, name: 'Carolina Rojas' },
      shift: { id: seedTrip.shiftId },
      vehicle: { identifier: vehicles[0].identifier, status: 'OPERATIONAL' },
      stale: expect.any(Boolean),
      signalLost: expect.any(Boolean),
    });
    expect(response.body.line.code).toBeTruthy();
    expect(response.body.latitude).toBeTypeOf('number');
    expect(response.body.at).toBeTruthy(); // hora de la última actualización
    expect(response.body.pendingStops).toHaveLength(1);
    expect(response.body.pendingStops[0]).toMatchObject({
      stopId: seedStops[seedStops.length - 1].id,
      openRequests: 1,
    });
    expect(response.body.incidents.length).toBeGreaterThanOrEqual(1);
  });

  it('una solicitud cerrada deja de aparecer como pendiente', async () => {
    const linkage = await Linkage.findByPk(linkageId);
    await StopRequest.update(
      { status: 'CLOSED', closeReason: 'UNLINKED', closedAt: new Date() },
      { where: { linkageId: linkage.id } },
    );
    const response = await get(`/api/v1/admin/live/trips/${seedTrip.id}`, admin);
    expect(response.body.pendingStops).toEqual([]);
  });

  it('rechaza un viaje inexistente y uno que no está en curso', async () => {
    const missing = await get('/api/v1/admin/live/trips/999999', admin);
    expect(missing.status).toBe(404);
    const cancelled = await Trip.findOne({ where: { status: 'CANCELLED' } });
    const closed = await get(`/api/v1/admin/live/trips/${cancelled.id}`, admin);
    expect(closed.status).toBe(409);
    expect(closed.body.error.code).toBe('TRIP_NOT_IN_PROGRESS');
  });

  it('solo lo ve un administrador', async () => {
    const response = await get(`/api/v1/admin/live/trips/${seedTrip.id}`, tokens.carolina);
    expect(response.status).toBe(403);
  });
});

describe('métricas y configuración (ADM-06; C74, C78)', () => {
  it('entrega métricas globales consistentes con la operación', async () => {
    const response = await get('/api/v1/admin/metrics', admin);
    expect(response.status).toBe(200);
    expect(response.body.trips.planned).toBeGreaterThanOrEqual(3);
    expect(response.body.trips.cancelled).toBeGreaterThanOrEqual(2);
    expect(response.body.trips.activeNow).toBeGreaterThanOrEqual(1);
    expect(response.body.incidents.byStatus.RESOLVED).toBeGreaterThanOrEqual(1);
    expect(response.body.incidents.bySeverity.HIGH).toBeGreaterThanOrEqual(1);
    expect(response.body.parameters.toleranceMinutes).toBe(5);
  });

  it('compara el tiempo real con el estimado y cuenta los vehículos activos (C78)', async () => {
    await Route.update({ estimatedDurationS: 1800 }, { where: { id: seedTrip.routeId } });
    const base = new Date(Date.now() - 3 * 24 * 60 * MIN);
    const shift = await Shift.create({
      driverId: drivers.ana.id,
      vehicleId: vehicles[3].id,
      createdBy: 1,
      scheduledStart: base,
      scheduledEnd: new Date(base.getTime() + 120 * MIN),
      actualStart: base,
      actualEnd: new Date(base.getTime() + 60 * MIN),
      status: 'FINISHED',
    });
    await Trip.create({
      shiftId: shift.id,
      routeId: seedTrip.routeId,
      sequence: 1,
      scheduledStart: base,
      actualStart: base,
      actualEnd: new Date(base.getTime() + 45 * MIN),
      status: 'FINISHED',
      endReason: 'TERMINAL_REACHED',
      startDelayMin: 0,
    });
    const range = (from, to) =>
      `from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;

    const measured = await get(
      `/api/v1/admin/metrics?${range(new Date(base.getTime() - 60 * MIN), new Date(base.getTime() + 60 * MIN))}`,
      admin,
    );
    expect(measured.status).toBe(200);
    expect(measured.body.trips.durationVsEstimate).toEqual({
      sampleSize: 1,
      averageActualMin: 45,
      averageEstimatedMin: 30,
    });

    const empty = await get(
      `/api/v1/admin/metrics?${range(new Date(base.getTime() - 600 * MIN), new Date(base.getTime() - 500 * MIN))}`,
      admin,
    );
    expect(empty.body.trips.planned).toBe(0); // el rango sí acota los viajes
    expect(empty.body.shifts.finished).toBe(0);
    expect(empty.body.trips.durationVsEstimate).toEqual({
      sampleSize: 0,
      averageActualMin: null,
      averageEstimatedMin: null,
    });

    const all = await get('/api/v1/admin/metrics', admin);
    const active = await Trip.findAll({
      where: { status: 'IN_PROGRESS' },
      include: [{ model: Shift, required: true }],
    });
    expect(all.body.trips.activeNow).toBe(active.length);
    expect(all.body.trips.vehiclesActive).toBe(
      new Set(active.map((trip) => trip.Shift.vehicleId)).size,
    );
  });

  it('filtra las métricas por línea y rechaza una línea inexistente', async () => {
    const route = await Route.findByPk(seedTrip.routeId);
    const response = await get(`/api/v1/admin/metrics?lineId=${route.lineId}`, admin);
    expect(response.status).toBe(200);
    expect(response.body.range.lineId).toBe(route.lineId);
    const missing = await get('/api/v1/admin/metrics?lineId=9999', admin);
    expect(missing.status).toBe(404);
  });

  it('filtra las métricas por rango de fechas', async () => {
    const from = new Date(Date.now() - 60 * MIN).toISOString();
    const response = await get(`/api/v1/admin/metrics?from=${encodeURIComponent(from)}`, admin);
    expect(response.status).toBe(200);
  });

  it('entrega y actualiza la configuración operativa (C74)', async () => {
    const current = await get('/api/v1/admin/operation-settings', admin);
    expect(current.status).toBe(200);
    expect(current.body).toMatchObject({
      toleranceMinutes: 5,
      staleLocationSeconds: 30,
      lostLocationSeconds: 120,
      stopPassRadiusM: 40,
      minRequestDistanceM: 150,
    });
    const updated = await put('/api/v1/admin/operation-settings', admin, { toleranceMinutes: 7 });
    expect(updated.status).toBe(200);
    expect(updated.body.toleranceMinutes).toBe(7);
    const fresh = await OperationSettings.findOne();
    expect(fresh.updatedBy).toBeTruthy();
    await put('/api/v1/admin/operation-settings', admin, { toleranceMinutes: 5 });
  });

  it('edita los umbrales de ubicación atrasada y perdida (C04)', async () => {
    const updated = await put('/api/v1/admin/operation-settings', admin, {
      staleLocationSeconds: 45,
      lostLocationSeconds: 180,
    });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({
      toleranceMinutes: 5,
      staleLocationSeconds: 45,
      lostLocationSeconds: 180,
      stopPassRadiusM: 40,
      minRequestDistanceM: 150,
    });

    // La perdida debe quedar después de la atrasada, con los valores vigentes.
    const invertedPair = await put('/api/v1/admin/operation-settings', admin, {
      staleLocationSeconds: 200,
    });
    expect(invertedPair.status).toBe(400);
    expect(invertedPair.body.error.details[0].path).toBe('lostLocationSeconds');

    const empty = await put('/api/v1/admin/operation-settings', admin, {});
    expect(empty.status).toBe(400);
    const outOfRange = await put('/api/v1/admin/operation-settings', admin, {
      lostLocationSeconds: 100000,
    });
    expect(outOfRange.status).toBe(400);

    // El radio de paso y la distancia mínima no se editan por la API.
    const readOnly = await put('/api/v1/admin/operation-settings', admin, {
      stopPassRadiusM: 5,
    });
    expect(readOnly.status).toBe(400);
    expect((await OperationSettings.findOne()).stopPassRadiusM).toBe(40);

    await put('/api/v1/admin/operation-settings', admin, {
      staleLocationSeconds: 30,
      lostLocationSeconds: 120,
    });
  });
});

describe('desvíos de ruta en el lote de GPS (C78)', () => {
  it('abre un episodio al alejarse más de 100 m de la polilínea', async () => {
    const far = {
      latitude: seedStops[0].latitude + 0.01, // ~1,1 km al norte
      longitude: seedStops[0].longitude,
      recordedAt: new Date().toISOString(),
    };
    const response = await post(`/api/v1/driver/trips/${seedTrip.id}/locations`, tokens.carolina, {
      locations: [far],
    });
    expect(response.status).toBe(200);
    expect(response.body.deviation).toMatchObject({ open: true });
    expect(response.body.deviation.distanceM).toBeGreaterThan(ROUTE_DEVIATION.DISTANCE_M);
    const episode = await TripDeviation.findOne({
      where: { tripId: seedTrip.id },
      order: [['id', 'DESC']],
    });
    expect(episode.endedAt).toBeNull();
    expect(episode.maxDistanceM).toBeGreaterThan(ROUTE_DEVIATION.DISTANCE_M);
  });

  it('cierra el episodio al volver dentro del trazado', async () => {
    const back = {
      latitude: seedStops[0].latitude,
      longitude: seedStops[0].longitude,
      recordedAt: new Date(Date.now() + 5000).toISOString(),
    };
    const response = await post(`/api/v1/driver/trips/${seedTrip.id}/locations`, tokens.carolina, {
      locations: [back],
    });
    expect(response.status).toBe(200);
    expect(response.body.deviation).toMatchObject({ closed: true });
    const episode = await TripDeviation.findOne({
      where: { tripId: seedTrip.id },
      order: [['id', 'DESC']],
    });
    expect(episode.endedAt).toBeTruthy();
  });

  it('sin geometría no hay detección de desvío', async () => {
    const anaShift = await Shift.findOne({ where: { driverId: drivers.ana.id } });
    const anaTrip = await Trip.scope('withGeometry').findOne({ where: { shiftId: anaShift.id } });
    await Route.update(
      { geometry: null, distanceM: null, estimatedDurationS: null, geometryStatus: 'PENDING' },
      { where: { id: anaTrip.routeId } },
    );
    await Trip.update({ routeGeometry: null }, { where: { id: anaTrip.id } });
    await anaTrip.reload();
    expect(anaTrip.routeGeometry).toBeNull();
    const response = await post(`/api/v1/driver/trips/${anaTrip.id}/locations`, tokens.ana, {
      locations: [
        {
          latitude: seedStops[0].latitude + 0.02,
          longitude: seedStops[0].longitude,
          recordedAt: new Date().toISOString(),
        },
      ],
    });
    expect(response.status).toBe(200);
    expect(response.body.deviation).toBeNull();
  });
});
