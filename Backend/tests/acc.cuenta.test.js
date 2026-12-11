import { beforeAll, afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import { generateSync } from 'otplib';

// Eliminación de la cuenta propia (DELETE /me) y purga de sesiones de invitado vencidas.

const sentEmails = [];
vi.mock('../src/shared/mailer.js', () => ({
  sendVerificationCodeEmail: vi.fn(async (mail) => {
    sentEmails.push(mail);
    return true;
  }),
  sendPasswordResetEmail: vi.fn(async () => true),
  sendDriverActivationEmail: vi.fn(async () => true),
  sendMail: vi.fn(async () => true),
}));
vi.mock('../src/shared/sms.js', () => ({
  assertSmsAvailable: vi.fn(),
  sendSmsCode: vi.fn(async () => true),
}));
// Cada idToken simulado es una cuenta de Google distinta.
vi.mock('../src/modules/acc/google.js', () => ({
  verifyGoogleIdToken: vi.fn(async (idToken) => ({
    email: `${idToken}@gmail.com`,
    name: 'Usuario Google',
    providerUserId: `sub-${idToken}`,
  })),
}));

import { sequelize, applySqlitePragmas } from '../src/db/connection.js';
import { createMigrator } from '../src/db/migrator.js';
import { createApp } from '../src/app.js';
import { clearRateLimits } from '../src/shared/rateLimit.js';
import { encryptSecret, generateTotpSecret } from '../src/shared/totp.js';
import { GUEST_RETENTION_DAYS } from '../src/config/constants.js';
import { purgeExpiredGuestSessions } from '../src/jobs/index.js';
import {
  Driver,
  FavoriteLine,
  FavoriteStop,
  GuestSession,
  Line,
  Linkage,
  Notification,
  Preference,
  PushToken,
  Route,
  Session,
  Shift,
  Stop,
  StopRequest,
  Trip,
  User,
  Vehicle,
  VerificationToken,
} from '../src/db/models/index.js';

const app = createApp();
const agent = () => request(app);
const PASSWORD = 'Clave#Segura9';
const DAY_MS = 24 * 60 * 60 * 1000;
const now = () => new Date();
const totp = (secret) => generateSync({ secret, digits: 6, period: 30 });

let admin;
let driverUser;
let line;
let stop;
let trip;

beforeAll(async () => {
  await applySqlitePragmas(sequelize);
  await createMigrator(sequelize).up();

  admin = await User.create({
    role: 'ADMIN',
    name: 'Admin',
    email: 'admin@cuenta.cl',
    authProvider: 'EMAIL',
    passwordHash: await bcrypt.hash(PASSWORD, 4),
    verifiedAt: now(),
    termsAcceptedAt: now(),
  });
  driverUser = await User.create({
    role: 'DRIVER',
    name: 'Conductora',
    email: 'conductora@cuenta.cl',
    authProvider: 'EMAIL',
    passwordHash: await bcrypt.hash(PASSWORD, 4),
    verifiedAt: now(),
    termsAcceptedAt: now(),
  });
  await Driver.create({ userId: driverUser.id, rut: '22222222-2' });

  line = await Line.create({
    code: 'C1',
    name: 'Línea Cuenta',
    color: '#0000FF',
    searchText: 'c1',
  });
  const route = await Route.create({ lineId: line.id, direction: 'OUTBOUND' });
  stop = await Stop.create({
    code: 'CP1',
    name: 'Paradero Cuenta',
    latitude: -23.65,
    longitude: -70.4,
    searchText: 'cp1',
  });
  const vehicle = await Vehicle.create({
    identifier: 'CV1',
    licensePlate: 'CC11DD',
    linkCode: 'CLINK1',
    capacity: 20,
  });
  const shift = await Shift.create({
    driverId: driverUser.id,
    vehicleId: vehicle.id,
    createdBy: admin.id,
    scheduledStart: now(),
    scheduledEnd: new Date(Date.now() + 6 * 60 * 60 * 1000),
  });
  trip = await Trip.create({
    shiftId: shift.id,
    routeId: route.id,
    sequence: 1,
    scheduledStart: now(),
  });
});

beforeEach(() => {
  clearRateLimits();
});

afterAll(async () => {
  await sequelize.close();
});

const lastCode = () => sentEmails.at(-1)?.code;

async function registerVerified(email) {
  await agent()
    .post('/api/v1/auth/register')
    .send({
      name: 'Pasajera',
      email,
      password: PASSWORD,
      confirmPassword: PASSWORD,
      termsAccepted: true,
    })
    .expect(201);
  await agent().post('/api/v1/auth/verify').send({ email, code: lastCode() }).expect(200);
  const { body } = await agent()
    .post('/api/v1/auth/login')
    .send({ identifier: email, password: PASSWORD })
    .expect(200);
  return { token: body.token, user: await User.findOne({ where: { email } }) };
}

const deleteMe = (token, body = {}) =>
  agent().delete('/api/v1/me').set('Authorization', `Bearer ${token}`).send(body);

const login = (email, password = PASSWORD) =>
  agent().post('/api/v1/auth/login').send({ identifier: email, password });

// Filas de cada tabla que dependen del usuario.
async function rowsOf(userId) {
  const linkages = await Linkage.findAll({ where: { userId } });
  return {
    linkages: linkages.length,
    stopRequests: await StopRequest.count({ where: { linkageId: linkages.map((l) => l.id) } }),
    notifications: await Notification.count({ where: { userId } }),
    favoriteLines: await FavoriteLine.count({ where: { userId } }),
    favoriteStops: await FavoriteStop.count({ where: { userId } }),
    preferences: await Preference.count({ where: { userId } }),
    pushTokens: await PushToken.count({ where: { userId } }),
    verificationTokens: await VerificationToken.count({ where: { userId } }),
    sessions: await Session.count({ where: { userId } }),
  };
}

async function seedActivity(userId, suffix) {
  const linkage = await Linkage.create({
    tripId: trip.id,
    userId,
    method: 'QR',
    linkedAt: now(),
  });
  await StopRequest.create({ linkageId: linkage.id, stopId: stop.id, requestedAt: now() });
  await Notification.create({
    userId,
    type: 'STOP_NEXT',
    message: 'Aviso',
    relatedType: 'trip',
    relatedId: trip.id,
  });
  await FavoriteLine.create({ userId, lineId: line.id });
  await FavoriteStop.create({ userId, stopId: stop.id });
  await PushToken.create({
    userId,
    token: `ExponentPushToken[${suffix}]`,
    platform: 'ANDROID',
    lastSeenAt: now(),
  });
}

describe('DELETE /me: cuenta de correo', () => {
  it('con la contraseña mala responde 401 y no borra nada', async () => {
    const { token, user } = await registerVerified('mala@correo.cl');
    await deleteMe(token, {}).expect(400);
    const wrong = await deleteMe(token, { password: 'Otra#Clave99' }).expect(401);
    expect(wrong.body.error.message).toBe('La contraseña no es correcta');
    expect(await User.findByPk(user.id)).not.toBeNull();
    await agent().get('/api/v1/me').set('Authorization', `Bearer ${token}`).expect(200);
  });

  it('con la contraseña buena borra la cuenta, su vinculación activa y lo demás', async () => {
    const { token, user } = await registerVerified('borrar@correo.cl');
    const other = await registerVerified('vecina@correo.cl');
    await seedActivity(user.id, 'borrar');
    await seedActivity(other.user.id, 'vecina');
    const otherBefore = await rowsOf(other.user.id);

    await deleteMe(token, { password: PASSWORD }).expect(204);

    expect(await User.findByPk(user.id)).toBeNull();
    const after = await rowsOf(user.id);
    expect(Object.values(after).every((count) => count === 0)).toBe(true);

    await agent().get('/api/v1/me').set('Authorization', `Bearer ${token}`).expect(401);
    await login('borrar@correo.cl').expect(401);

    // La otra pasajera conserva todo.
    expect(await rowsOf(other.user.id)).toEqual(otherBefore);
    expect(otherBefore.linkages).toBe(1);
    expect(otherBefore.stopRequests).toBe(1);
    await agent().get('/api/v1/me').set('Authorization', `Bearer ${other.token}`).expect(200);
  });

  it('las contraseñas malas cuentan en el bloqueo del ingreso', async () => {
    const { token } = await registerVerified('bloqueo@correo.cl');
    for (let i = 0; i < 4; i += 1) {
      await deleteMe(token, { password: 'Otra#Clave99' }).expect(401);
    }
    const locked = await deleteMe(token, { password: 'Otra#Clave99' }).expect(429);
    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
    await deleteMe(token, { password: PASSWORD }).expect(429);
    await login('bloqueo@correo.cl').expect(429);
  });
});

describe('DELETE /me: verificación en dos pasos', () => {
  it('sin código responde 400; con código malo 401; con código válido 204', async () => {
    const { token, user } = await registerVerified('tfa@correo.cl');
    const enable = await agent()
      .post('/api/v1/auth/2fa/enable')
      .set('Authorization', `Bearer ${token}`)
      .send({ password: PASSWORD })
      .expect(200);
    const { secret } = enable.body;
    await agent()
      .post('/api/v1/auth/2fa/confirm')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: totp(secret) })
      .expect(200);

    const noCode = await deleteMe(token, { password: PASSWORD }).expect(400);
    expect(noCode.body.error.details).toContainEqual({
      path: 'code',
      message: 'Ingresa el código de tu autenticador',
    });
    const wrong = totp(secret) === '000000' ? '111111' : '000000';
    await deleteMe(token, { password: PASSWORD, code: wrong }).expect(401);
    expect(await User.findByPk(user.id)).not.toBeNull();

    await deleteMe(token, { password: PASSWORD, code: totp(secret) }).expect(204);
    expect(await User.findByPk(user.id)).toBeNull();
  });

  it('con la contraseña buena, los códigos malos llegan al bloqueo', async () => {
    const { token } = await registerVerified('tfa-bloqueo@correo.cl');
    const { body } = await agent()
      .post('/api/v1/auth/2fa/enable')
      .set('Authorization', `Bearer ${token}`)
      .send({ password: PASSWORD })
      .expect(200);
    await agent()
      .post('/api/v1/auth/2fa/confirm')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: totp(body.secret) })
      .expect(200);
    const wrong = totp(body.secret) === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i += 1) {
      await deleteMe(token, { password: PASSWORD, code: wrong }).expect(401);
    }
    const locked = await deleteMe(token, { password: PASSWORD, code: wrong }).expect(429);
    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
  });
});

describe('DELETE /me: cuenta de Google', () => {
  async function googleSession(idToken) {
    const { body } = await agent().post('/api/v1/auth/google').send({ idToken }).expect(201);
    return { token: body.token, user: await User.findByPk(body.user.id) };
  }

  it('exige un ID token reciente de la misma cuenta', async () => {
    const { token, user } = await googleSession('google-cuenta-a-eliminar');
    const noToken = await deleteMe(token, {}).expect(400);
    expect(noToken.body.error.details).toContainEqual({
      path: 'idToken',
      message: 'Confirma tu cuenta de Google para eliminarla',
    });
    await deleteMe(token, { password: PASSWORD }).expect(400);
    const other = await deleteMe(token, { idToken: 'otra-cuenta-google' }).expect(401);
    expect(other.body.error.message).toBe('Esta cuenta de Google no es la de tu sesión');
    expect(await User.findByPk(user.id)).not.toBeNull();

    await deleteMe(token, { idToken: 'google-cuenta-a-eliminar' }).expect(204);
    expect(await User.findByPk(user.id)).toBeNull();
  });

  it('con 2FA pide además el código', async () => {
    const { token, user } = await googleSession('google-cuenta-con-2fa');
    const secret = generateTotpSecret();
    await user.update({ twoFactorSecret: encryptSecret(secret), twoFactorEnabled: true });
    await deleteMe(token, { idToken: 'google-cuenta-con-2fa' }).expect(400);
    await deleteMe(token, { idToken: 'google-cuenta-con-2fa', code: totp(secret) }).expect(204);
    expect(await User.findByPk(user.id)).toBeNull();
  });
});

describe('DELETE /me: otros roles y sin sesión', () => {
  it('conductor y administrador reciben 403', async () => {
    for (const email of ['conductora@cuenta.cl', 'admin@cuenta.cl']) {
      const { body } = await login(email).expect(200);
      const response = await deleteMe(body.token, { password: PASSWORD }).expect(403);
      expect(response.body.error.message).toBe(
        'Las cuentas de conductor y administrador las gestiona un administrador',
      );
    }
    expect(await User.findByPk(admin.id)).not.toBeNull();
    expect(await User.findByPk(driverUser.id)).not.toBeNull();
  });

  it('sin sesión responde 401 y un invitado 403', async () => {
    await agent().delete('/api/v1/me').send({ password: PASSWORD }).expect(401);
    const guest = (await agent().post('/api/v1/guest/sessions').expect(201)).body.token;
    await deleteMe(guest, { password: PASSWORD }).expect(403);
  });
});

describe('purga de sesiones de invitado vencidas', () => {
  async function guestWithActivity(expiredDaysAgo, suffix) {
    const expiresAt = new Date(Date.now() - expiredDaysAgo * DAY_MS);
    const guest = await GuestSession.create({ lastSeenAt: expiresAt, expiresAt });
    const linkage = await Linkage.create({
      tripId: trip.id,
      guestSessionId: guest.id,
      method: 'CODE',
      linkedAt: expiresAt,
      unlinkedAt: expiresAt,
      endReason: 'TRIP_FINISHED',
    });
    await StopRequest.create({
      linkageId: linkage.id,
      stopId: stop.id,
      status: 'CLOSED',
      closeReason: 'TRIP_FINISHED',
      requestedAt: expiresAt,
      closedAt: expiresAt,
    });
    await Notification.create({
      guestSessionId: guest.id,
      type: 'STOP_NEXT',
      message: 'Aviso',
      relatedType: 'trip',
      relatedId: trip.id,
    });
    await PushToken.create({
      guestSessionId: guest.id,
      token: `ExponentPushToken[guest-${suffix}]`,
      platform: 'IOS',
      lastSeenAt: expiresAt,
    });
    return { guest, linkage };
  }

  const countsOf = async (guestSessionId, linkageId) => ({
    guest: await GuestSession.count({ where: { id: guestSessionId } }),
    linkages: await Linkage.count({ where: { guestSessionId } }),
    stopRequests: await StopRequest.count({ where: { linkageId } }),
    notifications: await Notification.count({ where: { guestSessionId } }),
    pushTokens: await PushToken.count({ where: { guestSessionId } }),
  });

  it(`borra lo vencido hace más de ${GUEST_RETENTION_DAYS} días y nada más; es idempotente`, async () => {
    const old = await guestWithActivity(31, 'vieja');
    const recent = await guestWithActivity(5, 'reciente');
    const passenger = await registerVerified('intacta@correo.cl');
    await seedActivity(passenger.user.id, 'intacta');
    const passengerBefore = await rowsOf(passenger.user.id);

    expect(await purgeExpiredGuestSessions()).toBe(1);
    expect(Object.values(await countsOf(old.guest.id, old.linkage.id))).toEqual([0, 0, 0, 0, 0]);
    expect(Object.values(await countsOf(recent.guest.id, recent.linkage.id))).toEqual([
      1, 1, 1, 1, 1,
    ]);
    expect(await rowsOf(passenger.user.id)).toEqual(passengerBefore);

    expect(await purgeExpiredGuestSessions()).toBe(0);
    expect(await GuestSession.count({ where: { id: recent.guest.id } })).toBe(1);
  });
});
