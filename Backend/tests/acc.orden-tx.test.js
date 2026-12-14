import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';

// Los cuatro flujos que cambian la clave: bcrypt corre antes de abrir la
// transacción y, dentro de ella, la fila del usuario se bloquea antes que el
// token y las sesiones.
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
vi.mock('../src/realtime/index.js', async (importOriginal) => {
  const original = await importOriginal();
  return { ...original, disconnectUser: vi.fn() };
});

import { sequelize, applySqlitePragmas } from '../src/db/connection.js';
import { createMigrator } from '../src/db/migrator.js';
import { createApp } from '../src/app.js';
import { clearRateLimits } from '../src/shared/rateLimit.js';
import { createDriverActivation } from '../src/modules/acc/auth.service.js';
import { Driver, Session, User, VerificationToken } from '../src/db/models/index.js';

const app = createApp();
const agent = () => request(app);

const PASSWORD = 'Clave#Segura9';
const NEW_PASSWORD = 'Nueva#Clave77';

beforeAll(async () => {
  await applySqlitePragmas(sequelize);
  await createMigrator(sequelize).up();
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

let n = 0;
const body = { password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD };

// Cada flujo prepara su cuenta y devuelve la llamada que cambia la clave.
const flows = {
  'recuperar con enlace': async () => {
    n += 1;
    const email = `orden.reset${n}@correo.cl`;
    await registerVerified(email);
    await agent().post('/api/v1/auth/password/forgot').send({ email }).expect(200);
    const token = new URL(
      sentEmails.filter((m) => m.kind === 'passwordReset').at(-1).url,
    ).searchParams.get('token');
    return () =>
      agent()
        .post('/api/v1/auth/password/reset')
        .send({ token, ...body });
  },
  'recuperar con SMS': async () => {
    n += 1;
    const phone = `+5693333444${n}`;
    await agent()
      .post('/api/v1/auth/register/phone')
      .send({
        name: 'Orden SMS',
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
    await agent().post('/api/v1/auth/recovery/phone').send({ phone }).expect(200);
    const { code } = sentSms.at(-1);
    return () =>
      agent()
        .post('/api/v1/auth/recovery/phone/confirm')
        .send({ phone, code, ...body });
  },
  'cambiar la clave': async () => {
    n += 1;
    const email = `orden.cambio${n}@correo.cl`;
    await registerVerified(email);
    const login = await agent()
      .post('/api/v1/auth/login')
      .send({ identifier: email, password: PASSWORD })
      .expect(200);
    return () =>
      agent()
        .post('/api/v1/auth/password/change')
        .set('Authorization', `Bearer ${login.body.token}`)
        .send({ currentPassword: PASSWORD, ...body });
  },
  'activar al conductor': async () => {
    n += 1;
    const driverUser = await User.create({
      role: 'DRIVER',
      name: 'Conductor Orden',
      email: `conductor.orden${n}@voybus.cl`,
      authProvider: 'EMAIL',
      passwordHash: null,
      termsAcceptedAt: new Date(),
    });
    await Driver.create({ userId: driverUser.id, rut: `4444444${n}-4` });
    await createDriverActivation({ user: driverUser });
    const token = new URL(sentEmails.at(-1).url).searchParams.get('token');
    return () =>
      agent()
        .post('/api/v1/auth/activate')
        .send({ token, ...body });
  },
};

const EXPECTED_IN_TX = {
  'recuperar con enlace': ['lock-user', 'token', 'user', 'sessions', 'token'],
  'recuperar con SMS': ['lock-user', 'token', 'user', 'sessions', 'token'],
  'cambiar la clave': ['lock-user', 'user', 'sessions', 'token'],
  'activar al conductor': ['lock-user', 'token', 'user'],
};

// Registra, en orden, la apertura de la transacción, el hash y las operaciones
// de bloqueo y escritura de cada tabla que toca el flujo.
function traceCalls() {
  const events = [];
  const locks = [];
  let tx;
  const record = (name) => events.push(name);
  const spy = (target, method, name, when = () => true) => {
    const original = target[method];
    vi.spyOn(target, method).mockImplementation(function traced(...args) {
      if (when(...args)) record(name);
      return original.apply(this, args);
    });
  };
  const originalTx = sequelize.transaction;
  vi.spyOn(sequelize, 'transaction').mockImplementation(function tracedTx(...args) {
    record('tx');
    const nextArgs = [...args];
    const cb = nextArgs.at(-1);
    if (typeof cb === 'function') {
      nextArgs[nextArgs.length - 1] = (transaction) => {
        tx = transaction;
        return cb(transaction);
      };
    }
    return originalTx.apply(this, nextArgs);
  });
  spy(bcrypt, 'hash', 'hash');
  spy(User, 'findByPk', 'lock-user', (_id, options) => {
    if (!options?.lock) return false;
    locks.push(options);
    return true;
  });
  spy(User.prototype, 'save', 'user');
  spy(VerificationToken, 'update', 'token');
  spy(Session, 'update', 'sessions');
  return { events, locks, getTx: () => tx };
}

describe.each(Object.keys(flows))('%s', (name) => {
  it('calcula el hash de bcrypt antes de abrir la transacción', async () => {
    const run = await flows[name]();
    const { events } = traceCalls();
    await run().expect(200);
    expect(events.indexOf('hash')).toBeGreaterThanOrEqual(0);
    expect(events.indexOf('hash')).toBeLessThan(events.indexOf('tx'));
  });

  it('bloquea la fila del usuario antes que el token y las sesiones', async () => {
    const run = await flows[name]();
    const { events, locks, getTx } = traceCalls();
    await run().expect(200);
    const inTx = events.slice(events.indexOf('tx') + 1);
    expect(inTx).toEqual(EXPECTED_IN_TX[name]);
    expect(locks).toHaveLength(1);
    expect(locks[0].transaction).toBeDefined();
    expect(locks[0].transaction).toBe(getTx());
    expect(locks[0].lock).toBe(getTx().LOCK.NO_KEY_UPDATE);
  });
});

describe.each(['recuperar con enlace', 'recuperar con SMS', 'cambiar la clave'])('%s', (name) => {
  it('escribe sobre la fila bloqueada: la versión parte del valor actual', async () => {
    const run = await flows[name]();
    const versions = async () =>
      Object.fromEntries((await User.findAll()).map((u) => [u.id, u.passwordVersion]));
    const before = await versions();
    const original = sequelize.transaction;
    vi.spyOn(sequelize, 'transaction').mockImplementation(async function concurrent(...args) {
      await User.increment('passwordVersion', { where: {} });
      return original.apply(this, args);
    });
    await run().expect(200);
    const after = await versions();
    const steps = Object.keys(after).map((id) => after[id] - before[id]);
    expect(steps.filter((step) => step === 2)).toHaveLength(1);
  });
});
