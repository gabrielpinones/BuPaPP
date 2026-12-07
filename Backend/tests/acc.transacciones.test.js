import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

// Pasos de la cuenta que escriben en varias tablas: si uno falla a mitad, no
// queda nada a medias (el token sigue sirviendo, la clave y las sesiones no cambian).
const sentEmails = [];
const sentSms = [];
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
  sendMail: vi.fn(async () => true),
}));
vi.mock('../src/shared/sms.js', () => ({
  assertSmsAvailable: vi.fn(),
  sendSmsCode: vi.fn(async (sms) => {
    sentSms.push(sms);
    return true;
  }),
}));
vi.mock('../src/modules/acc/google.js', () => ({
  verifyGoogleIdToken: vi.fn(async () => ({
    email: 'google.tx@gmail.com',
    name: 'Google Tx',
    providerUserId: 'sub-tx',
  })),
}));
vi.mock('../src/realtime/index.js', async (importOriginal) => {
  const original = await importOriginal();
  return { ...original, disconnectUser: vi.fn() };
});

import { sequelize, applySqlitePragmas } from '../src/db/connection.js';
import { createMigrator } from '../src/db/migrator.js';
import { createApp } from '../src/app.js';
import { clearRateLimits } from '../src/shared/rateLimit.js';
import { disconnectUser } from '../src/realtime/index.js';
import { createDriverActivation } from '../src/modules/acc/auth.service.js';
import { Driver, Preference, PushToken, User, VerificationToken } from '../src/db/models/index.js';

const app = createApp();
const agent = () => request(app);

const PASSWORD = 'Clave#Segura9';
const NEW_PASSWORD = 'Nueva#Clave77';
const injected = () => new Error('falla inyectada');

beforeAll(async () => {
  await applySqlitePragmas(sequelize);
  await createMigrator(sequelize).up();
});

beforeEach(() => {
  clearRateLimits();
  disconnectUser.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await sequelize.close();
});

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
  const code = sentEmails.filter((m) => m.kind === 'verification').at(-1).code;
  await agent().post('/api/v1/auth/verify').send({ email, code }).expect(200);
}

const login = (identifier, password = PASSWORD) =>
  agent().post('/api/v1/auth/login').send({ identifier, password });

async function loginToken(identifier) {
  const response = await login(identifier).expect(200);
  return response.body.token;
}

const me = (token) => agent().get('/api/v1/me').set('Authorization', `Bearer ${token}`);

// La clave de antes sigue entrando y la sesión de antes sigue viva.
async function expectNothingChanged(identifier, token) {
  await me(token).expect(200);
  await login(identifier).expect(200);
  expect(disconnectUser).not.toHaveBeenCalled();
}

describe('cambio de clave en una sola transacción', () => {
  it('recuperar con enlace: si falla a mitad, el enlace sigue sirviendo y nada cambia', async () => {
    const email = 'tx.reset@correo.cl';
    await registerVerified(email);
    const token = await loginToken(email);
    await agent().post('/api/v1/auth/password/forgot').send({ email }).expect(200);
    const resetToken = new URL(
      sentEmails.filter((m) => m.kind === 'passwordReset').at(-1).url,
    ).searchParams.get('token');
    const reset = () =>
      agent()
        .post('/api/v1/auth/password/reset')
        .send({ token: resetToken, password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD });

    vi.spyOn(PushToken, 'destroy').mockRejectedValueOnce(injected());
    await reset().expect(500);
    await expectNothingChanged(email, token);

    await reset().expect(200);
    await me(token).expect(401);
    await login(email, NEW_PASSWORD).expect(200);
    const user = await User.findOne({ where: { email } });
    expect(disconnectUser).toHaveBeenCalledWith(user.id);
  });

  it('recuperar con SMS: si falla a mitad, el código sigue sirviendo; un código malo sigue contando', async () => {
    const phone = '+56911112222';
    await agent()
      .post('/api/v1/auth/register/phone')
      .send({
        name: 'Tx SMS',
        phone,
        password: PASSWORD,
        confirmPassword: PASSWORD,
        termsAccepted: true,
      })
      .expect(201);
    await agent()
      .post('/api/v1/auth/verify')
      .send({ phone, code: sentSms.at(-1).code })
      .expect(200);
    const token = await loginToken(phone);
    await agent().post('/api/v1/auth/recovery/phone').send({ phone }).expect(200);
    const { code } = sentSms.at(-1);
    const user = await User.findOne({ where: { phone } });
    const record = () =>
      VerificationToken.findOne({ where: { userId: user.id, type: 'PASSWORD_RESET' } });
    const confirm = (value) =>
      agent()
        .post('/api/v1/auth/recovery/phone/confirm')
        .send({ phone, code: value, password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD });

    const wrong = code === '000000' ? '111111' : '000000';
    await confirm(wrong).expect(401);
    expect((await record()).attempts).toBe(1);

    vi.spyOn(PushToken, 'destroy').mockRejectedValueOnce(injected());
    await confirm(code).expect(500);
    expect((await record()).usedAt).toBeNull();
    expect((await record()).attempts).toBe(2);
    await expectNothingChanged(phone, token);

    await confirm(code).expect(200);
    await me(token).expect(401);
    await login(phone, NEW_PASSWORD).expect(200);
    expect(disconnectUser).toHaveBeenCalledWith(user.id);
  });

  it('cambiar la clave: si falla a mitad, la clave y las sesiones quedan como estaban', async () => {
    const email = 'tx.cambio@correo.cl';
    await registerVerified(email);
    const token = await loginToken(email);
    const change = () =>
      agent()
        .post('/api/v1/auth/password/change')
        .set('Authorization', `Bearer ${token}`)
        .send({ currentPassword: PASSWORD, password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD });

    vi.spyOn(PushToken, 'destroy').mockRejectedValueOnce(injected());
    await change().expect(500);
    await expectNothingChanged(email, token);

    await change().expect(200);
    await me(token).expect(401);
    await login(email, NEW_PASSWORD).expect(200);
  });

  it('activar al conductor: si falla al guardar, el enlace sigue sirviendo', async () => {
    const driverUser = await User.create({
      role: 'DRIVER',
      name: 'Conductor Tx',
      email: 'conductor.tx@voybus.cl',
      authProvider: 'EMAIL',
      passwordHash: null,
      termsAcceptedAt: new Date(),
    });
    await Driver.create({ userId: driverUser.id, rut: '33333333-3' });
    await createDriverActivation({ user: driverUser });
    const token = new URL(sentEmails.at(-1).url).searchParams.get('token');
    const activate = () =>
      agent()
        .post('/api/v1/auth/activate')
        .send({ token, password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD });

    vi.spyOn(User.prototype, 'save').mockRejectedValueOnce(injected());
    await activate().expect(500);
    await driverUser.reload();
    expect(driverUser.passwordHash).toBeNull();

    await activate().expect(200);
    await login('conductor.tx@voybus.cl', NEW_PASSWORD).expect(200);
  });
});

describe('registro en una sola transacción', () => {
  const registrations = [
    {
      via: 'correo',
      send: () =>
        agent().post('/api/v1/auth/register').send({
          name: 'Sin Preferencias',
          email: 'tx.registro@correo.cl',
          password: PASSWORD,
          confirmPassword: PASSWORD,
          termsAccepted: true,
        }),
      where: { email: 'tx.registro@correo.cl' },
    },
    {
      via: 'teléfono',
      send: () =>
        agent().post('/api/v1/auth/register/phone').send({
          name: 'Sin Preferencias',
          phone: '+56933334444',
          password: PASSWORD,
          confirmPassword: PASSWORD,
          termsAccepted: true,
        }),
      where: { phone: '+56933334444' },
    },
    {
      via: 'Google',
      send: () =>
        agent().post('/api/v1/auth/google').send({ idToken: 'id-token-de-google-transaccion' }),
      where: { email: 'google.tx@gmail.com' },
    },
  ];

  it.each(registrations)(
    'por $via: si fallan las preferencias no queda la cuenta',
    async ({ send, where }) => {
      vi.spyOn(Preference, 'create').mockRejectedValueOnce(injected());
      await send().expect(500);
      expect(await User.findOne({ where })).toBeNull();

      await send().expect(201);
      const user = await User.findOne({ where });
      expect(await Preference.findOne({ where: { userId: user.id } })).not.toBeNull();
    },
  );
});
