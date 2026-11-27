import { beforeAll, afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import sharp from 'sharp';
import { createHash } from 'node:crypto';

// Correo y SMS se capturan en memoria; Google se simula. El código nunca
// viaja en la respuesta HTTP: los tests lo leen de las llamadas capturadas
// o de la base (caso del hash).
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
  sendMail: vi.fn(async (mail) => {
    sentEmails.push({ kind: 'raw', ...mail });
    return true;
  }),
}));
vi.mock('../src/shared/sms.js', () => ({
  assertSmsAvailable: vi.fn(),
  sendSmsCode: vi.fn(async (sms) => {
    sentSms.push(sms);
    return true;
  }),
}));
vi.mock('../src/modules/acc/google.js', () => ({
  verifyGoogleIdToken: vi.fn(async (idToken) => {
    if (idToken === 'id-token-de-google-en-conflicto') {
      return { email: 'maria@correo.cl', name: 'María', providerUserId: 'sub-conflicto' };
    }
    if (idToken === 'id-token-de-google-otra-cuenta') {
      return { email: 'google.user@gmail.com', name: 'Otra cuenta', providerUserId: 'sub-otra' };
    }
    return { email: 'google.user@gmail.com', name: 'Usuario Google', providerUserId: 'sub-123' };
  }),
}));

import { sequelize, applySqlitePragmas } from '../src/db/connection.js';
import { createMigrator } from '../src/db/migrator.js';
import { createApp } from '../src/app.js';
import { clearRateLimits } from '../src/shared/rateLimit.js';
import { DateTime } from 'luxon';
import { generateSync } from 'otplib';
import { BUSINESS_TIMEZONE, LOGIN_LOCK, VERIFICATION_CODE } from '../src/config/constants.js';
import {
  User,
  Driver,
  Line,
  Route,
  Stop,
  Vehicle,
  Shift,
  Trip,
  Linkage,
  StopRequest,
  VerificationToken,
} from '../src/db/models/index.js';
import { createDriverActivation } from '../src/modules/acc/auth.service.js';
import { assertSmsAvailable, sendSmsCode } from '../src/shared/sms.js';
import { sendPasswordResetEmail, sendVerificationCodeEmail } from '../src/shared/mailer.js';
import { AppError } from '../src/shared/errors.js';

const app = createApp();
const agent = () => request(app);
const sha256 = (value) => createHash('sha256').update(value).digest('hex');

const PASSWORD = 'Clave#Segura9';
const now = () => new Date();
const future = () => new Date(Date.now() + 6 * 60 * 60 * 1000);

const lastVerificationCode = () => {
  const mail = [...sentEmails].reverse().find((m) => m.kind === 'verification');
  return mail?.code;
};

let admin;

beforeAll(async () => {
  await applySqlitePragmas(sequelize);
  await createMigrator(sequelize).up();

  admin = await User.create({
    role: 'ADMIN',
    name: 'Admin',
    email: 'admin@test.cl',
    authProvider: 'EMAIL',
    passwordHash: 'hash',
    termsAcceptedAt: now(),
  });
});

beforeEach(() => {
  clearRateLimits();
});

afterAll(async () => {
  await sequelize.close();
});

// Registra una cuenta de correo y la verifica de una vez.
async function registerVerified(email, { name = 'Pasajera', password = PASSWORD } = {}) {
  await agent()
    .post('/api/v1/auth/register')
    .send({ name, email, password, confirmPassword: password, termsAccepted: true })
    .expect(201);
  const code = lastVerificationCode();
  expect(code).toMatch(/^\d{6}$/);
  await agent().post('/api/v1/auth/verify').send({ email, code }).expect(200);
  return { email, password };
}

async function login(email, password = PASSWORD) {
  const response = await agent().post('/api/v1/auth/login').send({ identifier: email, password });
  return response;
}

describe('registro y verificación (ACC-01, C10, C12)', () => {
  it('registra con correo, envía el código y verifica la cuenta', async () => {
    const response = await agent()
      .post('/api/v1/auth/register')
      .send({
        name: 'María Pérez',
        email: 'maria@correo.cl',
        password: PASSWORD,
        confirmPassword: PASSWORD,
        termsAccepted: true,
      })
      .expect(201);
    expect(response.body.registered).toBe(true);

    const user = await User.findOne({ where: { email: 'maria@correo.cl' } });
    expect(user.role).toBe('PASSENGER');
    expect(user.authProvider).toBe('EMAIL');
    expect(user.verifiedAt).toBeNull();
    expect(lastVerificationCode()).toMatch(/^\d{6}$/);

    await agent()
      .post('/api/v1/auth/verify')
      .send({ email: 'maria@correo.cl', code: '000000' })
      .expect(401);
    const code = lastVerificationCode();
    await agent().post('/api/v1/auth/verify').send({ email: 'maria@correo.cl', code }).expect(200);
    await user.reload();
    expect(user.verifiedAt).not.toBeNull();
  });

  it('rechaza contraseñas débiles con los requisitos que faltan (C21)', async () => {
    const response = await agent()
      .post('/api/v1/auth/register')
      .send({
        name: 'Débil',
        email: 'debil@correo.cl',
        password: 'corta',
        confirmPassword: 'corta',
        termsAccepted: true,
      })
      .expect(400);
    expect(response.body.error.details.length).toBeGreaterThan(0);
  });

  it('rechaza correos duplicados y exige aceptar los términos', async () => {
    await agent()
      .post('/api/v1/auth/register')
      .send({
        name: 'Copia',
        email: 'maria@correo.cl',
        password: PASSWORD,
        confirmPassword: PASSWORD,
        termsAccepted: true,
      })
      .expect(409);
    const withoutTerms = await agent()
      .post('/api/v1/auth/register')
      .send({
        name: 'Sin términos',
        email: 'terminos@correo.cl',
        password: PASSWORD,
        confirmPassword: PASSWORD,
        termsAccepted: false,
      })
      .expect(400);
    // El mensaje propio en español debe sobrevivir a la versión de zod (C28).
    expect(withoutTerms.body.error.details).toContainEqual({
      path: 'termsAccepted',
      message: 'Debes aceptar los términos',
    });
  });

  it('permite reenviar el código tras el período de espera', async () => {
    await agent()
      .post('/api/v1/auth/register')
      .send({
        name: 'Reenvío',
        email: 'reenvio@correo.cl',
        password: PASSWORD,
        confirmPassword: PASSWORD,
        termsAccepted: true,
      })
      .expect(201);

    // Reenvío inmediato: todavía dentro de los 60 s.
    const tooSoon = await agent()
      .post('/api/v1/auth/resend-code')
      .send({ email: 'reenvio@correo.cl' });
    expect(tooSoon.status).toBe(429);
    expect(tooSoon.body.error.code).toBe('RESEND_TOO_SOON');

    // Simula que el código anterior se creó hace 2 minutos.
    const user = await User.findOne({ where: { email: 'reenvio@correo.cl' } });
    await sequelize.query(
      'UPDATE verification_tokens SET created_at = ? WHERE user_id = ? AND used_at IS NULL',
      { replacements: [new Date(Date.now() - 2 * 60 * 1000), user.id] },
    );
    await agent().post('/api/v1/auth/resend-code').send({ email: 'reenvio@correo.cl' }).expect(200);

    // El código nuevo sirve y el anterior queda invalidado.
    const freshCode = lastVerificationCode();
    const userTokens = await sequelize.query(
      "SELECT token_hash, used_at IS NULL AS activo FROM verification_tokens WHERE user_id = ? AND type = 'EMAIL_VERIFICATION' ORDER BY id DESC LIMIT 1",
      { replacements: [user.id] },
    );
    expect(sha256(freshCode)).toBe(userTokens[0][0].token_hash);
    expect(Boolean(userTokens[0][0].activo)).toBe(true); // SQLite entrega 1; PostgreSQL, true
  });

  it('registra con teléfono y valida el código SMS (C10)', async () => {
    await agent()
      .post('/api/v1/auth/register/phone')
      .send({
        name: 'Teléfono',
        phone: '+56912345678',
        password: PASSWORD,
        confirmPassword: PASSWORD,
        termsAccepted: true,
      })
      .expect(201);
    const sms = sentSms.at(-1);
    expect(sms.to).toBe('+56912345678');
    await agent()
      .post('/api/v1/auth/verify')
      .send({ phone: '+56912345678', code: sms.code })
      .expect(200);
    const loginResponse = await login('+56912345678');
    expect(loginResponse.status).toBe(200);
    expect(loginResponse.body.token).toBeTruthy();
  });

  it('agota los intentos del código tras 5 errores', async () => {
    await agent()
      .post('/api/v1/auth/register')
      .send({
        name: 'Intentos',
        email: 'intentos@correo.cl',
        password: PASSWORD,
        confirmPassword: PASSWORD,
        termsAccepted: true,
      })
      .expect(201);
    for (let i = 0; i < 5; i += 1) {
      await agent()
        .post('/api/v1/auth/verify')
        .send({ email: 'intentos@correo.cl', code: '111111' })
        .expect(401);
    }
    const code = lastVerificationCode();
    await agent()
      .post('/api/v1/auth/verify')
      .send({ email: 'intentos@correo.cl', code })
      .expect(401); // agotado aunque el código sea el correcto
  });
});

describe('inicio y cierre de sesión (ACC-02, ACC-03, C14, C15, C16)', () => {
  let token;

  it('responde genérico con credenciales incorrectas', async () => {
    await registerVerified('login@correo.cl');
    const wrong = await login('login@correo.cl', 'Otra#Clave99');
    const unknown = await login('nadie@correo.cl');
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.message).toBe(unknown.body.error.message);
  });

  it('valida el cuerpo y responde los mensajes por defecto de zod en español (C28)', async () => {
    const response = await agent().post('/api/v1/auth/login').send({}).expect(400);
    const messages = response.body.error.details.map((detail) => detail.message);
    expect(messages.length).toBeGreaterThan(0);
    for (const message of messages) expect(message).toMatch(/inválida/);
  });

  it('bloquea la cuenta tras 5 intentos fallidos y la libera al vencer la espera', async () => {
    for (let i = 0; i < 5; i += 1) {
      await login('login@correo.cl', 'Otra#Clave99');
    }
    const blocked = await login('login@correo.cl', PASSWORD);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('ACCOUNT_LOCKED');

    // Adelanta el reloj del bloqueo.
    const user = await User.findOne({ where: { email: 'login@correo.cl' } });
    user.lockedUntil = new Date(Date.now() - 1000);
    await user.save();
    const ok = await login('login@correo.cl');
    expect(ok.status).toBe(200);
  });

  it('exige verificación antes de entrar y rechaza cuentas deshabilitadas', async () => {
    await agent()
      .post('/api/v1/auth/register')
      .send({
        name: 'Sin verificar',
        email: 'sinverificar@correo.cl',
        password: PASSWORD,
        confirmPassword: PASSWORD,
        termsAccepted: true,
      })
      .expect(201);
    const unverified = await login('sinverificar@correo.cl');
    expect(unverified.status).toBe(403);
    expect(unverified.body.error.code).toBe('ACCOUNT_NOT_VERIFIED');

    await registerVerified('deshabilitada@correo.cl');
    const user = await User.findOne({ where: { email: 'deshabilitada@correo.cl' } });
    user.status = 'DISABLED';
    await user.save();
    const disabled = await login('deshabilitada@correo.cl');
    expect(disabled.status).toBe(403);
    expect(disabled.body.error.code).toBe('ACCOUNT_DISABLED');
  });

  it('crea la sesión, la valida y la revoca al cerrar sesión', async () => {
    const response = await login('login@correo.cl');
    expect(response.status).toBe(200);
    token = response.body.token;
    expect(response.body.user.email).toBe('login@correo.cl');

    const me = await agent().get('/api/v1/me').set('Authorization', `Bearer ${token}`).expect(200);
    expect(me.body.role).toBe('PASSENGER');

    await agent().post('/api/v1/auth/logout').set('Authorization', `Bearer ${token}`).expect(200);
    await agent().get('/api/v1/me').set('Authorization', `Bearer ${token}`).expect(401);
  });
});

describe('acceso con Google (C11)', () => {
  it('crea la cuenta la primera vez y entra directo después', async () => {
    const first = await agent()
      .post('/api/v1/auth/google')
      .send({ idToken: 'id-token-de-google-prueba-valido' })
      .expect(201);
    expect(first.body.isNew).toBe(true);
    expect(first.body.user.authProvider).toBe('GOOGLE');
    const second = await agent()
      .post('/api/v1/auth/google')
      .send({ idToken: 'id-token-de-google-prueba-valido' })
      .expect(200);
    expect(second.body.isNew).toBe(false);
    expect(second.body.token).toBeTruthy();
  });

  it('rechaza si el correo ya existe con otro método e indica cuál', async () => {
    const response = await agent()
      .post('/api/v1/auth/google')
      .send({ idToken: 'id-token-de-google-en-conflicto' })
      .expect(409);
    expect(response.body.error.details.method).toBe('EMAIL');
  });

  it('otra cuenta de Google con el mismo correo no entra a la cuenta existente', async () => {
    const response = await agent()
      .post('/api/v1/auth/google')
      .send({ idToken: 'id-token-de-google-otra-cuenta' });
    expect(response.status).toBe(401);
    expect(response.body.token).toBeUndefined();
  });

  it('una cuenta deshabilitada no entra con Google (403, como con la contraseña)', async () => {
    const user = await User.findOne({ where: { email: 'google.user@gmail.com' } });
    await user.update({ status: 'DISABLED' });
    try {
      const response = await agent()
        .post('/api/v1/auth/google')
        .send({ idToken: 'id-token-de-google-prueba-valido' });
      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('ACCOUNT_DISABLED');
      expect(response.body.token).toBeUndefined();
    } finally {
      await user.update({ status: 'ACTIVE' });
    }
  });
});

describe('flujos que no delatan si la cuenta existe', () => {
  const WRONG = 'Otra#Clave99';
  const NOBODY = 'nadie.existe@correo.cl';

  it('el ingreso compara una contraseña igual con cuenta inexistente, sin contraseña o con la contraseña mala', async () => {
    await registerVerified('conocida@correo.cl');
    const compare = vi.spyOn(bcrypt, 'compare');
    try {
      const messages = [];
      // google.user@gmail.com es una cuenta de Google: no tiene contraseña.
      for (const identifier of [NOBODY, 'google.user@gmail.com', 'conocida@correo.cl']) {
        compare.mockClear();
        const response = await login(identifier, WRONG);
        expect(response.status, identifier).toBe(401);
        expect(compare, identifier).toHaveBeenCalledTimes(1);
        messages.push(response.body.error.message);
      }
      expect(new Set(messages).size).toBe(1);
    } finally {
      compare.mockRestore();
    }
  });

  it('una cuenta deshabilitada solo lo dice a quien acierta la contraseña', async () => {
    await registerVerified('baja@correo.cl');
    const user = await User.findOne({ where: { email: 'baja@correo.cl' } });
    await user.update({ status: 'DISABLED' });

    const wrong = await login('baja@correo.cl', WRONG);
    const nobody = await login(NOBODY, WRONG);
    expect(wrong.status).toBe(401);
    expect(wrong.body.error).toEqual(nobody.body.error);

    const right = await login('baja@correo.cl');
    expect(right.status).toBe(403);
    expect(right.body.error.code).toBe('ACCOUNT_DISABLED');
    // Acertar devolvió su cupo: queda solo el intento fallido.
    expect((await User.findByPk(user.id)).failedLoginAttempts).toBe(1);
  });

  it('reenviar el código responde igual exista, esté verificada o no la cuenta', async () => {
    await registerVerified('cuenta.final@correo.cl');
    await agent()
      .post('/api/v1/auth/register')
      .send({
        name: 'Pendiente',
        email: 'pendiente@correo.cl',
        password: PASSWORD,
        confirmPassword: PASSWORD,
        termsAccepted: true,
      })
      .expect(201);
    const pending = await User.findOne({ where: { email: 'pendiente@correo.cl' } });
    await sequelize.query('UPDATE verification_tokens SET created_at = ? WHERE user_id = ?', {
      replacements: [new Date(Date.now() - 2 * 60 * 1000), pending.id],
    });

    const bodies = [];
    for (const email of [NOBODY, 'cuenta.final@correo.cl', 'pendiente@correo.cl']) {
      const response = await agent().post('/api/v1/auth/resend-code').send({ email });
      expect(response.status, email).toBe(200);
      bodies.push(response.body);
    }
    expect(bodies[0]).toEqual(bodies[1]);
    expect(bodies[0]).toEqual(bodies[2]);
    expect(bodies[0]).not.toHaveProperty('sent');
  });

  describe('la respuesta no espera el envío, que es lo más lento y solo ocurre si la cuenta existe', () => {
    // El envío queda pendiente hasta que la prueba lo libera; si la ruta lo esperara,
    // la respuesta no llegaría y gana el temporizador.
    const hang = (mockedSender) => {
      let release;
      mockedSender.mockImplementationOnce(
        () => new Promise((resolve) => (release = () => resolve(true))),
      );
      return () => release();
    };
    const answeredBeforeSending = async (call) => {
      const timeout = new Promise((resolve) => setTimeout(() => resolve('colgada'), 2000));
      const outcome = await Promise.race([call, timeout]);
      return outcome !== 'colgada' && outcome.status === 200;
    };

    it('recuperación de contraseña por correo', async () => {
      await registerVerified('olvidadiza@correo.cl');
      const release = hang(sendPasswordResetEmail);
      const call = agent()
        .post('/api/v1/auth/password/forgot')
        .send({ email: 'olvidadiza@correo.cl' });
      expect(await answeredBeforeSending(call)).toBe(true);
      release();
    });

    it('reenvío del código de verificación', async () => {
      await agent()
        .post('/api/v1/auth/register')
        .send({
          name: 'Reenvío rápido',
          email: 'rapida@correo.cl',
          password: PASSWORD,
          confirmPassword: PASSWORD,
          termsAccepted: true,
        })
        .expect(201);
      const user = await User.findOne({ where: { email: 'rapida@correo.cl' } });
      await sequelize.query('UPDATE verification_tokens SET created_at = ? WHERE user_id = ?', {
        replacements: [new Date(Date.now() - 2 * 60 * 1000), user.id],
      });
      const release = hang(sendVerificationCodeEmail);
      const call = agent().post('/api/v1/auth/resend-code').send({ email: 'rapida@correo.cl' });
      expect(await answeredBeforeSending(call)).toBe(true);
      release();
    });

    it('recuperación por SMS', async () => {
      await agent()
        .post('/api/v1/auth/register/phone')
        .send({
          name: 'SMS rápido',
          phone: '+56933334444',
          password: PASSWORD,
          confirmPassword: PASSWORD,
          termsAccepted: true,
        })
        .expect(201);
      await agent()
        .post('/api/v1/auth/verify')
        .send({ phone: '+56933334444', code: sentSms.at(-1).code })
        .expect(200);
      const release = hang(sendSmsCode);
      const call = agent().post('/api/v1/auth/recovery/phone').send({ phone: '+56933334444' });
      expect(await answeredBeforeSending(call)).toBe(true);
      release();
    });
  });
});

describe('códigos de verificación con solicitudes simultáneas (C10, C12, C20)', () => {
  it('una ráfaga de códigos erróneos gasta un intento cada uno: tras 5 no sirve ni el correcto', async () => {
    const email = 'rafagacodigo@correo.cl';
    await agent()
      .post('/api/v1/auth/register')
      .send({
        name: 'Ráfaga de códigos',
        email,
        password: PASSWORD,
        confirmPassword: PASSWORD,
        termsAccepted: true,
      })
      .expect(201);
    const real = lastVerificationCode();
    const wrong = real === '000000' ? '000001' : '000000';

    const burst = 30;
    const responses = await Promise.all(
      Array.from({ length: burst }, () =>
        agent().post('/api/v1/auth/verify').send({ email, code: wrong }),
      ),
    );
    expect(responses.every((response) => response.status === 401)).toBe(true);
    // Solo MAX_ATTEMPTS códigos llegan a compararse; el último y el resto agotan.
    const compared = responses.filter(
      (response) => response.body.error.message === 'El código no es válido',
    );
    expect(compared).toHaveLength(VERIFICATION_CODE.MAX_ATTEMPTS - 1);

    const user = await User.findOne({ where: { email } });
    const token = await VerificationToken.findOne({
      where: { userId: user.id, type: 'EMAIL_VERIFICATION' },
      order: [['id', 'DESC']],
    });
    expect(token.attempts).toBe(VERIFICATION_CODE.MAX_ATTEMPTS);

    const late = await agent().post('/api/v1/auth/verify').send({ email, code: real });
    expect(late.status).toBe(401);
    expect(late.body.error.message).toMatch(/Agotaste los intentos/);
  });

  it('el código de recuperación sirve una sola vez aunque lleguen dos solicitudes a la vez', async () => {
    const phone = '+56955556666';
    await agent()
      .post('/api/v1/auth/register/phone')
      .send({
        name: 'Una sola vez',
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
    const code = sentSms.at(-1).code;

    const passwords = ['Primera#Clave1', 'Segunda#Clave2'];
    const confirm = (password) =>
      agent()
        .post('/api/v1/auth/recovery/phone/confirm')
        .send({ phone, code, password, confirmPassword: password });
    const responses = await Promise.all(passwords.map(confirm));
    expect(responses.map((response) => response.status).sort()).toEqual([200, 401]);

    // Queda vigente solo la contraseña de la solicitud que ganó.
    const winner = passwords[responses.findIndex((response) => response.status === 200)];
    const loser = passwords.find((password) => password !== winner);
    expect((await login(phone, winner)).status).toBe(200);
    expect((await login(phone, loser)).status).toBe(401);
  });
});

describe('verificación en dos pasos (C13)', () => {
  let secret;
  let token2fa;

  it('habilita 2FA con confirmación por código del autenticador', async () => {
    await registerVerified('dosfactores@correo.cl');
    const loginResponse = await login('dosfactores@correo.cl');
    token2fa = loginResponse.body.token;

    const enable = await agent()
      .post('/api/v1/auth/2fa/enable')
      .set('Authorization', `Bearer ${token2fa}`)
      .send({ password: PASSWORD })
      .expect(200);
    secret = enable.body.secret;
    expect(secret).toBeTruthy();
    expect(enable.body.keyUri).toContain('otpauth://totp/VoyBus');

    await agent()
      .post('/api/v1/auth/2fa/confirm')
      .set('Authorization', `Bearer ${token2fa}`)
      .send({ code: '000000' })
      .expect(401);

    const { generateSync } = await import('otplib');
    const code = generateSync({ secret, digits: 6, period: 30 });
    await agent()
      .post('/api/v1/auth/2fa/confirm')
      .set('Authorization', `Bearer ${token2fa}`)
      .send({ code })
      .expect(200);
  });

  it('exige el código 2FA al iniciar sesión', async () => {
    const pending = await login('dosfactores@correo.cl');
    expect(pending.status).toBe(200);
    expect(pending.body.twoFactorRequired).toBe(true);
    expect(pending.body.pendingToken).toBeTruthy();

    await agent()
      .post('/api/v1/auth/2fa')
      .send({ pendingToken: pending.body.pendingToken, code: '000000' })
      .expect(401);

    const { generateSync } = await import('otplib');
    const code = generateSync({ secret, digits: 6, period: 30 });
    const confirmed = await agent()
      .post('/api/v1/auth/2fa')
      .send({ pendingToken: pending.body.pendingToken, code })
      .expect(200);
    expect(confirmed.body.token).toBeTruthy();

    await agent()
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${confirmed.body.token}`)
      .expect(200);
  });

  it('el token intermedio no sirve como sesión: 401 en la API, no un error', async () => {
    const pending = await login('dosfactores@correo.cl');
    expect(pending.body.pendingToken).toBeTruthy();
    for (const path of ['/api/v1/me', '/api/v1/notifications', '/api/v1/auth/2fa/enable']) {
      const method = path.endsWith('enable') ? 'post' : 'get';
      const response = await agent()
        [method](path)
        .set('Authorization', `Bearer ${pending.body.pendingToken}`);
      expect(response.status, path).toBe(401);
    }
  });

  it('se desactiva con un código válido', async () => {
    const { generateSync } = await import('otplib');
    const code = generateSync({ secret, digits: 6, period: 30 });
    await agent()
      .post('/api/v1/auth/2fa/disable')
      .set('Authorization', `Bearer ${token2fa}`)
      .send({ code })
      .expect(200);
    const direct = await login('dosfactores@correo.cl');
    expect(direct.body.token).toBeTruthy();
    expect(direct.body.twoFactorRequired).toBeUndefined();
  });
});

describe('bloqueo por intentos con solicitudes simultáneas y 2FA (C13, C14, C18)', () => {
  const WRONG = 'Otra#Clave99';
  const failedAttemptsOf = async (email) =>
    (await User.findOne({ where: { email } })).failedLoginAttempts;

  it('una ráfaga de contraseñas incorrectas ocupa los cupos y bloquea la cuenta', async () => {
    await registerVerified('rafaga@correo.cl');
    const burst = 20;
    const responses = await Promise.all(
      Array.from({ length: burst }, () => login('rafaga@correo.cl', WRONG)),
    );
    const statuses = responses.map((response) => response.status);
    // Solo los cupos anteriores al último llegan a comparar y responden 401; el
    // último cupo bloquea y el resto de la ráfaga recibe 429 sin que se evalúe.
    const comparisons = LOGIN_LOCK.MAX_ATTEMPTS - 1;
    expect(statuses.filter((status) => status === 401)).toHaveLength(comparisons);
    expect(statuses.filter((status) => status === 429)).toHaveLength(burst - comparisons);

    const user = await User.findOne({ where: { email: 'rafaga@correo.cl' } });
    expect(user.failedLoginAttempts).toBe(0); // la espera sustituye al contador
    expect(user.lockedUntil.getTime()).toBeGreaterThan(Date.now());
    // Con la cuenta bloqueada, ni la contraseña correcta entra.
    expect((await login('rafaga@correo.cl')).status).toBe(429);
  });

  it('tres fallos seguidos y un acierto dejan el contador en cero', async () => {
    await registerVerified('contador@correo.cl');
    for (let i = 0; i < 3; i += 1) {
      expect((await login('contador@correo.cl', WRONG)).status).toBe(401);
    }
    expect(await failedAttemptsOf('contador@correo.cl')).toBe(3);
    expect((await login('contador@correo.cl')).status).toBe(200);
    expect(await failedAttemptsOf('contador@correo.cl')).toBe(0);
  });

  it('el cambio de contraseña usa el mismo contador, también en ráfaga (C18)', async () => {
    await registerVerified('cambiaraf@correo.cl');
    const { token } = (await login('cambiaraf@correo.cl')).body;
    const burst = 10;
    const responses = await Promise.all(
      Array.from({ length: burst }, () =>
        agent().post('/api/v1/auth/password/change').set('Authorization', `Bearer ${token}`).send({
          currentPassword: WRONG,
          password: 'Cambio#Clave1',
          confirmPassword: 'Cambio#Clave1',
        }),
      ),
    );
    const statuses = responses.map((response) => response.status);
    const comparisons = LOGIN_LOCK.MAX_ATTEMPTS - 1;
    expect(statuses.filter((status) => status === 401)).toHaveLength(comparisons);
    expect(statuses.filter((status) => status === 429)).toHaveLength(burst - comparisons);
    const user = await User.findOne({ where: { email: 'cambiaraf@correo.cl' } });
    expect(user.lockedUntil.getTime()).toBeGreaterThan(Date.now());
  });

  describe('cuenta con verificación en dos pasos', () => {
    const email = 'dosfactoresbloqueo@correo.cl';
    let secret;
    const validCode = () => generateSync({ secret, digits: 6, period: 30 });
    const wrongCode = () => String((Number(validCode()) + 1) % 1_000_000).padStart(6, '0');
    // Contraseña correcta: devuelve el token pendiente a la espera del código.
    const startLogin = async () => {
      const response = await login(email);
      expect(response.status).toBe(200);
      return response.body.pendingToken;
    };
    const sendCode = (pendingToken, code) =>
      agent().post('/api/v1/auth/2fa').send({ pendingToken, code });

    beforeAll(async () => {
      await registerVerified(email);
      const { token } = (await login(email)).body;
      const enable = await agent()
        .post('/api/v1/auth/2fa/enable')
        .set('Authorization', `Bearer ${token}`)
        .send({ password: PASSWORD })
        .expect(200);
      secret = enable.body.secret;
      await agent()
        .post('/api/v1/auth/2fa/confirm')
        .set('Authorization', `Bearer ${token}`)
        .send({ code: validCode() })
        .expect(200);
    });

    it('empezar el ingreso sin completarlo no consume intentos', async () => {
      for (let i = 0; i < LOGIN_LOCK.MAX_ATTEMPTS + 1; i += 1) await startLogin();
      const user = await User.findOne({ where: { email } });
      expect(user.failedLoginAttempts).toBe(0);
      expect(user.lockedUntil).toBeNull();
    });

    it('los códigos incorrectos cuentan y volver a entrar con la contraseña no los borra', async () => {
      const first = await startLogin();
      for (let i = 0; i < LOGIN_LOCK.MAX_ATTEMPTS - 1; i += 1) {
        expect((await sendCode(first, wrongCode())).status).toBe(401);
      }
      expect(await failedAttemptsOf(email)).toBe(LOGIN_LOCK.MAX_ATTEMPTS - 1);

      // Quien conoce la contraseña no puede alternar «entrar» y «probar códigos»:
      // el paso de la contraseña devuelve su cupo pero conserva los fallos.
      const second = await startLogin();
      expect(await failedAttemptsOf(email)).toBe(LOGIN_LOCK.MAX_ATTEMPTS - 1);
      const locked = await sendCode(second, wrongCode());
      expect(locked.status).toBe(429);
      expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');

      // Bloqueada, ni el código correcto ni la contraseña sirven.
      expect((await sendCode(second, validCode())).status).toBe(429);
      expect((await login(email)).status).toBe(429);
    });

    it('al vencer el bloqueo, el código correcto entra y el contador vuelve a cero', async () => {
      await User.update({ lockedUntil: new Date(Date.now() - 1000) }, { where: { email } });
      const pendingToken = await startLogin();
      const done = await sendCode(pendingToken, validCode());
      expect(done.status).toBe(200);
      expect(done.body.token).toBeTruthy();
      const user = await User.findOne({ where: { email } });
      expect(user.failedLoginAttempts).toBe(0);
      expect(user.lockedUntil).toBeNull();
    });
  });
});

describe('recuperación y cambio de contraseña (ACC-04, C18, C19, C20)', () => {
  it('envía enlace de recuperación de un solo uso y revoca las sesiones', async () => {
    await registerVerified('recupera@correo.cl');
    const loginResponse = await login('recupera@correo.cl');
    const oldToken = loginResponse.body.token;

    // Correo desconocido: misma respuesta genérica y sin correo enviado.
    const before = sentEmails.length;
    const generic = await agent()
      .post('/api/v1/auth/password/forgot')
      .send({ email: 'inexistente@correo.cl' })
      .expect(200);
    expect(generic.body.message).toBeTruthy();
    expect(sentEmails.length).toBe(before);

    await agent()
      .post('/api/v1/auth/password/forgot')
      .send({ email: 'recupera@correo.cl' })
      .expect(200);
    const mail = sentEmails.at(-1);
    expect(mail.kind).toBe('passwordReset');
    const tokenFromUrl = new URL(mail.url).searchParams.get('token');

    // El enlace del correo abre una página de verdad (C19).
    const page = new URL(mail.url);
    await agent().get(`${page.pathname}${page.search}`).expect(200);

    const nueva = 'Nueva#Clave77';
    await agent()
      .post('/api/v1/auth/password/reset')
      .send({ token: tokenFromUrl, password: nueva, confirmPassword: nueva })
      .expect(200);

    // Un solo uso.
    await agent()
      .post('/api/v1/auth/password/reset')
      .send({ token: tokenFromUrl, password: nueva, confirmPassword: nueva })
      .expect(401);
    // Las sesiones quedaron revocadas (C19).
    await agent().get('/api/v1/me').set('Authorization', `Bearer ${oldToken}`).expect(401);
    await login('recupera@correo.cl', nueva).then((r) => expect(r.status).toBe(200));
  });

  it('recupera cuentas de teléfono con código SMS', async () => {
    await agent()
      .post('/api/v1/auth/register/phone')
      .send({
        name: 'Recupera SMS',
        phone: '+56987654321',
        password: PASSWORD,
        confirmPassword: PASSWORD,
        termsAccepted: true,
      })
      .expect(201);
    const smsCode = sentSms.at(-1).code;
    await agent()
      .post('/api/v1/auth/verify')
      .send({ phone: '+56987654321', code: smsCode })
      .expect(200);

    await agent().post('/api/v1/auth/recovery/phone').send({ phone: '+56987654321' }).expect(200);
    const recovery = sentSms.at(-1);
    expect(recovery.purpose).toBe('PASSWORD_RESET');
    const nueva = 'Sms#Clave123';
    await agent()
      .post('/api/v1/auth/recovery/phone/confirm')
      .send({ phone: '+56987654321', code: recovery.code, password: nueva, confirmPassword: nueva })
      .expect(200);
    await login('+56987654321', nueva).then((r) => expect(r.status).toBe(200));
  });

  it('cambia la contraseña solo con la actual y revoca las sesiones', async () => {
    await registerVerified('cambia@correo.cl');
    const loginResponse = await login('cambia@correo.cl');
    const token = loginResponse.body.token;

    await agent()
      .post('/api/v1/auth/password/change')
      .set('Authorization', `Bearer ${token}`)
      .send({
        currentPassword: 'Mala#Clave123',
        password: 'Cambio#Clave1',
        confirmPassword: 'Cambio#Clave1',
      })
      .expect(401)
      // Una contraseña mal escrita no es una sesión vencida: el cliente no debe cerrar la sesión.
      .then((r) => expect(r.body.error.code).toBe('UNAUTHORIZED'));

    const user = await User.findOne({ where: { email: 'cambia@correo.cl' } });
    expect(user.failedLoginAttempts).toBe(1); // C18: mismo contador

    await agent()
      .post('/api/v1/auth/password/change')
      .set('Authorization', `Bearer ${token}`)
      .send({
        currentPassword: PASSWORD,
        password: 'Cambio#Clave1',
        confirmPassword: 'Cambio#Clave1',
      })
      .expect(200);
    await agent()
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(401)
      .then((r) => expect(r.body.error.code).toBe('SESSION_EXPIRED'));
    await login('cambia@correo.cl', 'Cambio#Clave1').then((r) => expect(r.status).toBe(200));
  });
});

describe('activación de cuenta de conductor (C07)', () => {
  it('fija la contraseña con el enlace de 72 h, de un solo uso', async () => {
    const driverUser = await User.create({
      role: 'DRIVER',
      name: 'Conductora',
      email: 'conductora@voybus.cl',
      authProvider: 'EMAIL',
      passwordHash: null,
      termsAcceptedAt: now(),
    });
    await Driver.create({ userId: driverUser.id, rut: '11111111-1' });
    await createDriverActivation({ user: driverUser });
    const mail = sentEmails.at(-1);
    expect(mail.kind).toBe('activation');
    const rawToken = new URL(mail.url).searchParams.get('token');

    // El enlace del correo abre la página de activación (C07).
    const page = new URL(mail.url);
    await agent().get(`${page.pathname}${page.search}`).expect(200);

    const clave = 'Conductor#123';
    await agent()
      .post('/api/v1/auth/activate')
      .send({ token: rawToken, password: clave, confirmPassword: clave })
      .expect(200);

    // Segundo uso: rechazado.
    await agent()
      .post('/api/v1/auth/activate')
      .send({ token: rawToken, password: clave, confirmPassword: clave })
      .expect(401);

    const response = await login('conductora@voybus.cl', clave);
    expect(response.status).toBe(200);
    expect(response.body.user.role).toBe('DRIVER');
  });
});

describe('páginas de los enlaces de correo (C19, C07)', () => {
  const TOKEN = 'ab12'.repeat(16);

  it.each([
    ['/api/v1/auth/password/reset', 'Nueva contraseña'],
    ['/api/v1/auth/activate', 'Activa tu cuenta'],
  ])('%s sirve el formulario con un script externo y nada en línea', async (path, heading) => {
    const response = await agent().get(`${path}?token=${TOKEN}`).expect(200);
    expect(response.type).toBe('text/html');
    expect(response.text).toContain(`<h1>${heading}</h1>`);
    expect(response.text).toContain(`action="${path}"`);
    expect(response.text).toContain(`name="token" value="${TOKEN}"`);

    // helmet fija `script-src 'self'`: un <script> con código en línea queda bloqueado.
    expect(response.headers['content-security-policy']).toContain("script-src 'self'");
    const scripts = [...response.text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
    expect(scripts).toHaveLength(1);
    expect(scripts[0][1]).toContain('src="/api/v1/auth/token-form.js"');
    expect(scripts[0][2].trim()).toBe('');
  });

  it('sirve el script con tipo JavaScript y lo apunta al action del formulario', async () => {
    const response = await agent().get('/api/v1/auth/token-form.js').expect(200);
    expect(response.headers['content-type']).toMatch(/javascript/);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.text).toContain('fetch(form.action');
    expect(response.text).toContain("'Content-Type': 'application/json'");
  });

  it('solo refleja el token si es hexadecimal', async () => {
    const response = await agent()
      .get('/api/v1/auth/password/reset')
      .query({ token: '"><script>alert(1)</script>' })
      .expect(200);
    expect(response.text).not.toContain('alert(1)');
    const [, reflected] = response.text.match(/name="token" value="([^"]*)"/);
    expect(reflected).toMatch(/^[a-f0-9]*$/);
  });
});

describe('perfil (ACC-05, C22, C23)', () => {
  let token;
  const email = 'perfil@correo.cl';

  beforeAll(async () => {
    await registerVerified(email);
    token = (await login(email)).body.token;
  });

  it('actualiza nombre y alias con normalización única', async () => {
    await agent()
      .patch('/api/v1/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Nombre malo 123' })
      .expect(400);

    const updated = await agent()
      .patch('/api/v1/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'María José', alias: 'mariaj' })
      .expect(200);
    expect(updated.body.alias).toBe('mariaj');

    // El alias es único sin distinguir mayúsculas (C23).
    const other = await registerVerified('otra@correo.cl');
    const otherToken = (await login(other.email)).body.token;
    const conflict = await agent()
      .patch('/api/v1/me')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ alias: 'MARIAJ' })
      .expect(409);
    expect(conflict.body.error.details.alias).toBe('MARIAJ');
  });

  it('sube una foto real, la reescala a 512×512 y la sirve solo a su dueño; quitarla vuelve a la predeterminada', async () => {
    const fake = await agent()
      .post('/api/v1/me/photo')
      .set('Authorization', `Bearer ${token}`)
      .attach('photo', Buffer.from('no es una imagen'), 'foto.png')
      .expect(400);
    expect(fake.body.error.message).toMatch(/imagen/);

    const big = await sharp({
      create: { width: 1200, height: 800, channels: 3, background: { r: 30, g: 120, b: 60 } },
    })
      .png()
      .toBuffer();
    const upload = () =>
      agent()
        .post('/api/v1/me/photo')
        .set('Authorization', `Bearer ${token}`)
        .attach('photo', big, 'perfil.png');
    const view = (url, bearer = token) => {
      const request = agent().get(url);
      return bearer ? request.set('Authorization', `Bearer ${bearer}`) : request;
    };

    const uploaded = await upload().expect(200);
    expect(uploaded.body.photoUrl).toMatch(
      new RegExp(`^/uploads/profiles/${uploaded.body.id}/[0-9a-f]{32}\\.jpg$`),
    );

    const served = await view(uploaded.body.photoUrl).expect(200);
    expect(served.headers['cache-control']).toBe('private, no-cache');
    const resized = await sharp(served.body).metadata();
    expect(resized.width).toBe(512);
    expect(resized.height).toBe(512);

    // Solo con sesión y solo su dueño: sin sesión 401; con la de otra cuenta, 404.
    await view(uploaded.body.photoUrl, null).expect(401);
    const other = await registerVerified('curiosa@correo.cl');
    const otherToken = (await login(other.email)).body.token;
    await view(uploaded.body.photoUrl, otherToken).expect(404);
    await view(`/uploads/profiles/${uploaded.body.id}.jpg`).expect(404);

    // Reemplazarla da una URL nueva y borra el archivo anterior.
    const replaced = await upload().expect(200);
    expect(replaced.body.photoUrl).not.toBe(uploaded.body.photoUrl);
    await view(uploaded.body.photoUrl).expect(404);
    await view(replaced.body.photoUrl).expect(200);

    const removed = await agent()
      .delete('/api/v1/me/photo')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(removed.body.photoUrl).toBeNull();
    await view(replaced.body.photoUrl).expect(404);
  });
});

describe('correo y preferencias (ACC-06, C24, C27, C29)', () => {
  let token;

  beforeAll(async () => {
    await registerVerified('preferencias@correo.cl');
    token = (await login('preferencias@correo.cl')).body.token;
  });

  it('cambia el correo solo tras verificar el nuevo (C24)', async () => {
    await agent()
      .put('/api/v1/me/email')
      .set('Authorization', `Bearer ${token}`)
      .send({ newEmail: 'nuevo@correo.cl', password: 'Mala#Clave123' })
      .expect(401);

    await agent()
      .put('/api/v1/me/email')
      .set('Authorization', `Bearer ${token}`)
      .send({ newEmail: 'nuevo@correo.cl', password: PASSWORD })
      .expect(200);

    // El código llega al correo NUEVO.
    const mail = sentEmails.at(-1);
    expect(mail.to).toBe('nuevo@correo.cl');

    await agent()
      .post('/api/v1/me/email/verify')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: '999999' })
      .expect(401);
    await agent()
      .post('/api/v1/me/email/verify')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: mail.code })
      .expect(200);

    const me = await agent().get('/api/v1/me').set('Authorization', `Bearer ${token}`).expect(200);
    expect(me.body.email).toBe('nuevo@correo.cl');
  });

  it('guarda el tema y los avisos por tipo', async () => {
    await agent()
      .put('/api/v1/me/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({ theme: 'NEON' })
      .expect(400);
    await agent()
      .put('/api/v1/me/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({ theme: 'DARK', notificationsByType: { TRIP_CANCELLED: true } })
      .expect(200);
    const preferences = await agent()
      .get('/api/v1/me/preferences')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(preferences.body.theme).toBe('DARK');
    expect(preferences.body.notificationsByType.TRIP_CANCELLED).toBe(true);
    expect(preferences.body.language).toBe('es'); // C28
  });
});

describe('favoritos e historial (ACC-05, ACC-07, C25, C31, C32)', () => {
  let token;
  let line;
  let stop;
  let stop2;

  beforeAll(async () => {
    await registerVerified('historial@correo.cl');
    token = (await login('historial@correo.cl')).body.token;

    line = await Line.create({
      code: 'H1',
      name: 'Línea Historial',
      color: '#00FF00',
      searchText: 'h1',
    });
    const route = await Route.create({ lineId: line.id, direction: 'OUTBOUND' });
    stop = await Stop.create({
      code: 'HP1',
      name: 'Paradero Historial 1',
      latitude: -33.0,
      longitude: -70.6,
      searchText: 'hp1',
    });
    stop2 = await Stop.create({
      code: 'HP2',
      name: 'Paradero Historial 2',
      latitude: -33.01,
      longitude: -70.61,
      searchText: 'hp2',
    });
    const vehicle = await Vehicle.create({
      identifier: 'HV1',
      licensePlate: 'HH11BB',
      linkCode: 'HLINK1',
      capacity: 20,
    });
    const driverUser = await User.create({
      role: 'DRIVER',
      name: 'Conductora H',
      email: 'driver-h@test.cl',
      authProvider: 'EMAIL',
      passwordHash: 'x',
      termsAcceptedAt: now(),
    });
    await Driver.create({ userId: driverUser.id, rut: '33333333-3' });
    const shift = await Shift.create({
      driverId: driverUser.id,
      vehicleId: vehicle.id,
      createdBy: admin.id,
      scheduledStart: now(),
      scheduledEnd: future(),
    });
    const trip = await Trip.create({
      shiftId: shift.id,
      routeId: route.id,
      sequence: 1,
      scheduledStart: now(),
    });
    const linkage = await Linkage.create({
      tripId: trip.id,
      userId: (await User.findOne({ where: { email: 'historial@correo.cl' } })).id,
      method: 'QR',
      linkedAt: now(),
      unlinkedAt: now(),
      endReason: 'TRIP_FINISHED',
    });
    await StopRequest.create({
      linkageId: linkage.id,
      stopId: stop.id,
      status: 'CLOSED',
      closeReason: 'STOP_PASSED',
      requestedAt: now(),
      closedAt: now(),
    });
    await StopRequest.create({
      linkageId: linkage.id,
      stopId: stop2.id,
      status: 'CLOSED',
      closeReason: 'CANCELLED_BY_PASSENGER',
      requestedAt: now(),
      closedAt: now(),
    });
  });

  it('agrega y quita favoritos de líneas y paraderos', async () => {
    await agent()
      .put(`/api/v1/me/favorites/lines/${line.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(201);
    await agent()
      .put(`/api/v1/me/favorites/lines/${line.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(201); // idempotente
    await agent()
      .put(`/api/v1/me/favorites/stops/${stop.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(201);
    await agent()
      .put('/api/v1/me/favorites/lines/999999')
      .set('Authorization', `Bearer ${token}`)
      .expect(404);

    const favorites = await agent()
      .get('/api/v1/me/favorites')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(favorites.body.lines.map((l) => l.id)).toContain(line.id);
    expect(favorites.body.stops.map((s) => s.id)).toContain(stop.id);

    await agent()
      .delete(`/api/v1/me/favorites/lines/${line.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const after = await agent()
      .get('/api/v1/me/favorites')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(after.body.lines).toHaveLength(0);
  });

  it('lista el historial con sus solicitudes y lo filtra por línea y fecha', async () => {
    const history = await agent()
      .get('/api/v1/me/history')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(history.body.total).toBe(1);
    const entry = history.body.items[0];
    expect(entry.line.code).toBe('H1');
    expect(entry.requests).toHaveLength(2);
    expect(entry.requests[0].stop.code).toBe('HP1');
    expect(entry.requests[0].closeReason).toBe('STOP_PASSED');

    const byLine = await agent()
      .get('/api/v1/me/history?lineId=999999')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(byLine.body.total).toBe(0);

    // El servicio interpreta from/to como fechas de negocio en America/Santiago,
    // no en UTC; cerca de medianoche local ambas fechas difieren.
    const santiagoToday = DateTime.now().setZone(BUSINESS_TIMEZONE).toISODate();
    const byDate = await agent()
      .get(`/api/v1/me/history?from=${santiagoToday}&to=${santiagoToday}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(byDate.body.total).toBe(1);

    const yesterday = DateTime.now().setZone(BUSINESS_TIMEZONE).minus({ days: 1 }).toISODate();
    const emptyDate = await agent()
      .get(`/api/v1/me/history?from=${yesterday}&to=${yesterday}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(emptyDate.body.total).toBe(0);
  });
});

describe('paginación del historial (ACC-07, C32)', () => {
  let token;
  let user;

  beforeAll(async () => {
    const trip = await Trip.findOne({ order: [['id', 'ASC']] });
    const stops = await Stop.findAll({ order: [['id', 'ASC']], limit: 2 });
    const { email } = await registerVerified('paginado@correo.cl');
    user = await User.findOne({ where: { email } });
    token = (await login(email)).body.token;
    // Tres vinculaciones cerradas, de 2 solicitudes cada una, de la más nueva a la más antigua.
    for (const minutesAgo of [1, 2, 3]) {
      const linkedAt = new Date(Date.now() - minutesAgo * 60 * 1000);
      const linkage = await Linkage.create({
        tripId: trip.id,
        userId: user.id,
        method: 'QR',
        linkedAt,
        unlinkedAt: new Date(linkedAt.getTime() + 1000),
        endReason: 'TRIP_FINISHED',
      });
      for (const [index, stop] of stops.entries()) {
        await StopRequest.create({
          linkageId: linkage.id,
          stopId: stop.id,
          status: 'CLOSED',
          closeReason: 'STOP_PASSED',
          requestedAt: new Date(linkedAt.getTime() + (index + 1) * 1000),
          closedAt: new Date(linkedAt.getTime() + (index + 2) * 1000),
        });
      }
    }
  });

  const page = async (number, pageSize = 2) =>
    (
      await agent()
        .get(`/api/v1/me/history?page=${number}&pageSize=${pageSize}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200)
    ).body;

  it('cada página trae pageSize entradas completas y el total cuadra con las páginas', async () => {
    const first = await page(1);
    const second = await page(2);
    expect(first).toMatchObject({ total: 3, page: 1, pageSize: 2 });
    expect(first.items).toHaveLength(2);
    expect(second.items).toHaveLength(1);
    for (const entry of [...first.items, ...second.items]) {
      expect(entry.requests).toHaveLength(2);
      const times = entry.requests.map((request) => new Date(request.requestedAt).getTime());
      expect(times[0]).toBeLessThan(times[1]); // de la más antigua a la más reciente
    }
    // Sin repetidas ni faltantes, de la vinculación más nueva a la más antigua.
    const linkedAt = [...first.items, ...second.items].map((entry) => entry.linkedAt);
    expect(new Set(linkedAt).size).toBe(3);
    expect([...linkedAt].sort().reverse()).toEqual(linkedAt);
    expect((await page(3)).items).toHaveLength(0);
  });

  it('con pageSize=1 recorre las tres vinculaciones, una por página', async () => {
    const ids = [];
    for (const number of [1, 2, 3]) {
      const body = await page(number, 1);
      expect(body.items).toHaveLength(1);
      expect(body.total).toBe(3);
      ids.push(body.items[0].linkageId);
    }
    expect(new Set(ids).size).toBe(3);
  });
});

describe('invitado (C06)', () => {
  it('crea una sesión de invitado con JWT de rol GUEST', async () => {
    const response = await agent().post('/api/v1/guest/sessions').expect(201);
    expect(response.body.token).toBeTruthy();
    expect(response.body.guestSessionId).toBeTruthy();

    // El invitado no entra a las secciones con cuenta.
    await agent()
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${response.body.token}`)
      .expect(403);

    // Actividad: desliza la ventana de expiración.
    const guest = await sequelize.query('SELECT * FROM guest_sessions WHERE id = ?', {
      replacements: [response.body.guestSessionId],
    });
    expect(guest[0][0].last_seen_at).toBeTruthy();
  });

  it('rechaza al invitado vencido', async () => {
    const response = await agent().post('/api/v1/guest/sessions').expect(201);
    await sequelize.query('UPDATE guest_sessions SET expires_at = ? WHERE id = ?', {
      replacements: [new Date(Date.now() - 60 * 1000), response.body.guestSessionId],
    });
    await agent()
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${response.body.token}`)
      .expect(401);
  });
});

describe('servidor sin proveedor de SMS (producción)', () => {
  const unavailable = () => {
    assertSmsAvailable.mockImplementationOnce(() => {
      throw new AppError(503, 'SMS_NOT_CONFIGURED', 'El envío de SMS no está disponible');
    });
  };

  it('registrar con teléfono responde 503 antes de crear la cuenta o el código', async () => {
    unavailable();
    const users = await User.count();
    const sent = sentSms.length;
    const response = await agent().post('/api/v1/auth/register/phone').send({
      name: 'Sin SMS',
      phone: '+56911112222',
      password: PASSWORD,
      confirmPassword: PASSWORD,
      termsAccepted: true,
    });
    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('SMS_NOT_CONFIGURED');
    expect(await User.count()).toBe(users);
    expect(sentSms).toHaveLength(sent);
  });

  it('reenviar el código y recuperar por teléfono responden 503 aunque la cuenta no exista', async () => {
    for (const [path, body] of [
      ['/api/v1/auth/resend-code', { phone: '+56900000000' }],
      ['/api/v1/auth/recovery/phone', { phone: '+56900000000' }],
    ]) {
      unavailable();
      const response = await agent().post(path).send(body);
      expect(response.status, path).toBe(503);
      expect(response.body.error.code).toBe('SMS_NOT_CONFIGURED');
    }
  });

  it('reenviar el código por correo no depende del SMS', async () => {
    unavailable(); // se consumiría solo si el flujo por correo llamara a assertSmsAvailable
    await agent().post('/api/v1/auth/resend-code').send({ email: 'nadie@correo.cl' }).expect(200);
    assertSmsAvailable.mockReset();
  });
});

describe('límite de solicitudes por IP (convención de seguridad)', () => {
  it('responde 429 tras superar el máximo de la ventana', async () => {
    let last;
    for (let i = 0; i < 101; i += 1) {
      last = await agent().post('/api/v1/auth/password/forgot').send({ email: 'nadie@correo.cl' });
    }
    expect(last.status).toBe(429);
    expect(last.body.error.code).toBe('RATE_LIMITED');
  });
});

describe('correo reservado por una cuenta sin verificar (auditoría)', () => {
  const register = (email, password) =>
    agent()
      .post('/api/v1/auth/register')
      .send({ name: 'Registro', email, password, confirmPassword: password, termsAccepted: true });

  // Los códigos de reenvío esperan 60 s: se envejece el último código del usuario.
  async function ageCodes(email) {
    const user = await User.findOne({ where: { email } });
    await VerificationToken.update(
      { createdAt: new Date(Date.now() - 2 * 60 * 1000) },
      { where: { userId: user.id } },
    );
  }

  it('el dueño del correo se registra sobre la cuenta sin verificar y se queda con ella', async () => {
    const attackerPassword = 'Atacante#Clave1';
    await register('reservado@correo.cl', attackerPassword).expect(201);
    const attackerCode = lastVerificationCode();
    await ageCodes('reservado@correo.cl');

    await register('reservado@correo.cl', PASSWORD).expect(201);
    const ownerCode = lastVerificationCode();
    expect(ownerCode).not.toBe(attackerCode);

    // El código anterior ya no sirve; el nuevo verifica la cuenta.
    await agent()
      .post('/api/v1/auth/verify')
      .send({ email: 'reservado@correo.cl', code: attackerCode })
      .expect(401);
    await agent()
      .post('/api/v1/auth/verify')
      .send({ email: 'reservado@correo.cl', code: ownerCode })
      .expect(200);

    // La contraseña es la del dueño, no la del primer registrante.
    await login('reservado@correo.cl', attackerPassword).then((r) => expect(r.status).toBe(401));
    await login('reservado@correo.cl', PASSWORD).then((r) => expect(r.status).toBe(200));
    expect(await User.count({ where: { email: 'reservado@correo.cl' } })).toBe(1);
  });

  it('un segundo registro inmediato responde 429 y no envía otro código', async () => {
    await register('rapido@correo.cl', PASSWORD).expect(201);
    const sent = sentEmails.length;
    const again = await register('rapido@correo.cl', 'Otra#Clave123').expect(429);
    expect(again.body.error.code).toBe('RESEND_TOO_SOON');
    expect(sentEmails).toHaveLength(sent);
    // La contraseña original sigue siendo la vigente tras verificar.
    await agent()
      .post('/api/v1/auth/verify')
      .send({ email: 'rapido@correo.cl', code: lastVerificationCode() })
      .expect(200);
    await login('rapido@correo.cl', PASSWORD).then((r) => expect(r.status).toBe(200));
  });

  it('una cuenta verificada sigue respondiendo 409', async () => {
    await registerVerified('ya.verificada@correo.cl');
    await register('ya.verificada@correo.cl', 'Otra#Clave123').expect(409);
    await login('ya.verificada@correo.cl', PASSWORD).then((r) => expect(r.status).toBe(200));
  });

  it('la purga borra las cuentas sin verificar de más de 48 h y respeta el resto', async () => {
    const { purgeUnverifiedAccounts } = await import('../src/modules/acc/jobs.service.js');
    await register('vieja@correo.cl', PASSWORD).expect(201);
    await register('reciente@correo.cl', PASSWORD).expect(201);
    await registerVerified('antigua-verificada@correo.cl');
    const longAgo = new Date(Date.now() - 49 * 60 * 60 * 1000);
    await User.update(
      { createdAt: longAgo },
      { where: { email: ['vieja@correo.cl', 'antigua-verificada@correo.cl'] }, silent: true },
    );

    expect(await purgeUnverifiedAccounts()).toBe(1);
    expect(await User.findOne({ where: { email: 'vieja@correo.cl' } })).toBeNull();
    expect(await User.findOne({ where: { email: 'reciente@correo.cl' } })).not.toBeNull();
    expect(await User.findOne({ where: { email: 'antigua-verificada@correo.cl' } })).not.toBeNull();
    // Tras la purga el correo vuelve a estar libre para su dueño.
    await register('vieja@correo.cl', PASSWORD).expect(201);
  });
});

describe('cambio de correo: contraseña, espera y código con tope (auditoría)', () => {
  async function sessionOf(email) {
    await registerVerified(email);
    return (await login(email)).body.token;
  }
  const requestChange = (token, newEmail, password = PASSWORD) =>
    agent()
      .put('/api/v1/me/email')
      .set('Authorization', `Bearer ${token}`)
      .send({ newEmail, password });
  const changeMails = () => sentEmails.filter((m) => m.kind === 'verification');

  it('las contraseñas erróneas cuentan en el bloqueo del ingreso', async () => {
    const token = await sessionOf('cambio.bloqueo@correo.cl');
    for (let i = 0; i < LOGIN_LOCK.MAX_ATTEMPTS - 1; i += 1) {
      await requestChange(token, 'destino.uno@correo.cl', 'Mala#Clave123').expect(401);
    }
    const locking = await requestChange(token, 'destino.uno@correo.cl', 'Mala#Clave123');
    expect(locking.status).toBe(429);
    expect(locking.body.error.code).toBe('ACCOUNT_LOCKED');
    // Con la cuenta bloqueada ni la contraseña correcta pasa, ni por esta ruta ni por el ingreso.
    const sent = changeMails().length;
    const blocked = await requestChange(token, 'destino.uno@correo.cl');
    expect(blocked.status).toBe(429);
    expect(changeMails()).toHaveLength(sent);
    await login('cambio.bloqueo@correo.cl').then((r) => expect(r.status).toBe(429));
  });

  it('dos solicitudes seguidas envían un solo correo; la segunda espera 60 s', async () => {
    const token = await sessionOf('cambio.espera@correo.cl');
    const before = changeMails().length;
    await requestChange(token, 'destino.dos@correo.cl').expect(200);
    const second = await requestChange(token, 'destino.dos@correo.cl');
    expect(second.status).toBe(429);
    expect(second.body.error.code).toBe('RESEND_TOO_SOON');
    expect(changeMails()).toHaveLength(before + 1);
  });

  it('las solicitudes simultáneas no esquivan la espera', async () => {
    const token = await sessionOf('cambio.paralelo@correo.cl');
    const before = changeMails().length;
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => requestChange(token, 'destino.tres@correo.cl')),
    );
    expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
    expect(responses.filter((r) => r.status === 429)).toHaveLength(4);
    expect(changeMails()).toHaveLength(before + 1);
  });

  it('una misma dirección recibe a lo más 3 códigos al día, aunque lo pidan cuentas distintas', async () => {
    const target = 'victima.sin.cuenta@correo.cl';
    const before = changeMails().length;
    for (let i = 0; i < 3; i += 1) {
      const token = await sessionOf(`atacante${i}@correo.cl`);
      await requestChange(token, target).expect(200);
    }
    const lastToken = await sessionOf('atacante3@correo.cl');
    const blocked = await requestChange(lastToken, target);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    // Los 4 registros enviaron su código de verificación; al destino solo llegaron 3.
    expect(changeMails().filter((m) => m.to === target)).toHaveLength(3);
    expect(changeMails().length - before).toBeGreaterThanOrEqual(3);
  });

  it('el código se agota a los 5 intentos aunque el último sea el correcto', async () => {
    const token = await sessionOf('cambio.codigo@correo.cl');
    await requestChange(token, 'destino.cuatro@correo.cl').expect(200);
    const { code } = sentEmails.at(-1);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < VERIFICATION_CODE.MAX_ATTEMPTS; i += 1) {
      await agent()
        .post('/api/v1/me/email/verify')
        .set('Authorization', `Bearer ${token}`)
        .send({ code: wrong })
        .expect(401);
    }
    await agent()
      .post('/api/v1/me/email/verify')
      .set('Authorization', `Bearer ${token}`)
      .send({ code })
      .expect(401);
    const me = await agent().get('/api/v1/me').set('Authorization', `Bearer ${token}`).expect(200);
    expect(me.body.email).toBe('cambio.codigo@correo.cl');
  });
});

// ---------- auditoría, fase 4: controles de intentos, enlaces y sesiones ----------

describe('Google con verificación en dos pasos (auditoría)', () => {
  const GOOGLE_TOKEN = 'id-token-de-google-de-esta-cuenta';
  const googleLogin = (idToken = GOOGLE_TOKEN) =>
    agent().post('/api/v1/auth/google').send({ idToken });

  it('el ingreso con Google pide el código cuando la cuenta tiene el factor activado', async () => {
    const first = await googleLogin();
    expect([200, 201]).toContain(first.status);
    const token = first.body.token;

    // Una cuenta de Google no tiene contraseña: activar el factor pide un ID token reciente
    // de la misma cuenta.
    const enableUrl = '/api/v1/auth/2fa/enable';
    const asSession = (req) => req.set('Authorization', `Bearer ${token}`);
    await asSession(agent().post(enableUrl)).send({}).expect(400);
    await asSession(agent().post(enableUrl)).send({ idToken: 'otra-cuenta-de-google-xxxxxxx' });
    await asSession(agent().post(enableUrl))
      .send({ idToken: 'id-token-de-google-otra-cuenta' })
      .expect(401);
    const enable = await asSession(agent().post(enableUrl))
      .send({ idToken: GOOGLE_TOKEN })
      .expect(200);
    const secret = enable.body.secret;
    await agent()
      .post('/api/v1/auth/2fa/confirm')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: generateSync({ secret, digits: 6, period: 30 }) })
      .expect(200);

    // Ahora Google ya no entrega sesión: entrega el paso intermedio.
    const second = await googleLogin().expect(200);
    expect(second.body.twoFactorRequired).toBe(true);
    expect(second.body.pendingToken).toBeTruthy();
    expect(second.body.token).toBeUndefined();

    await agent()
      .post('/api/v1/auth/2fa')
      .send({ pendingToken: second.body.pendingToken, code: '000000' })
      .expect(401);
    const done = await agent()
      .post('/api/v1/auth/2fa')
      .send({
        pendingToken: second.body.pendingToken,
        code: generateSync({ secret, digits: 6, period: 30 }),
      })
      .expect(200);
    expect(done.body.token).toBeTruthy();

    // Se deja la cuenta como estaba para las demás pruebas.
    await agent()
      .post('/api/v1/auth/2fa/disable')
      .set('Authorization', `Bearer ${done.body.token}`)
      .send({ code: generateSync({ secret, digits: 6, period: 30 }) })
      .expect(200);
    await googleLogin().expect(200);
  });
});

describe('verificación en dos pasos: autenticación fresca y conteo de intentos (auditoría)', () => {
  const as = (token, req) => req.set('Authorization', `Bearer ${token}`);
  const enable = (token, body) => as(token, agent().post('/api/v1/auth/2fa/enable')).send(body);
  const confirm = (token, code) =>
    as(token, agent().post('/api/v1/auth/2fa/confirm')).send({ code });
  const disable = (token, code) =>
    as(token, agent().post('/api/v1/auth/2fa/disable')).send({ code });

  async function sessionOf(email) {
    await registerVerified(email);
    return (await login(email)).body.token;
  }
  const totp = (secret) => generateSync({ secret, digits: 6, period: 30 });

  it('activar el factor exige la contraseña; sin ella o con una mala no se entrega el secreto', async () => {
    const token = await sessionOf('tfa.fresca@correo.cl');
    await enable(token, {}).expect(400);
    const wrong = await enable(token, { password: 'Mala#Clave123' }).expect(401);
    expect(wrong.body.secret).toBeUndefined();
    expect((await User.findOne({ where: { email: 'tfa.fresca@correo.cl' } })).twoFactorSecret).toBe(
      null,
    );
    await enable(token, { password: PASSWORD }).expect(200);
  });

  it('las contraseñas malas al activar cuentan en el bloqueo del ingreso', async () => {
    const token = await sessionOf('tfa.bloqueo@correo.cl');
    for (let i = 0; i < LOGIN_LOCK.MAX_ATTEMPTS - 1; i += 1) {
      await enable(token, { password: 'Mala#Clave123' }).expect(401);
    }
    const locking = await enable(token, { password: 'Mala#Clave123' });
    expect(locking.status).toBe(429);
    expect(locking.body.error.code).toBe('ACCOUNT_LOCKED');
    await login('tfa.bloqueo@correo.cl').then((r) => expect(r.status).toBe(429));
  });

  it('un invitado no puede tocar el factor: 403', async () => {
    const guest = (await agent().post('/api/v1/guest/sessions').expect(201)).body.token;
    await enable(guest, { password: PASSWORD }).expect(403);
    await confirm(guest, '123456').expect(403);
    await disable(guest, '123456').expect(403);
  });

  it('los códigos malos al desactivar bloquean la cuenta', async () => {
    const token = await sessionOf('tfa.desactivar@correo.cl');
    const { body } = await enable(token, { password: PASSWORD }).expect(200);
    await confirm(token, totp(body.secret)).expect(200);
    const wrong = totp(body.secret) === '000000' ? '111111' : '000000';

    for (let i = 0; i < LOGIN_LOCK.MAX_ATTEMPTS - 1; i += 1) {
      await disable(token, wrong).expect(401);
    }
    const locking = await disable(token, wrong);
    expect(locking.status).toBe(429);
    expect(locking.body.error.code).toBe('ACCOUNT_LOCKED');
    // Bloqueada, ni el código correcto desactiva el factor.
    await disable(token, totp(body.secret)).expect(429);
    expect(
      (await User.findOne({ where: { email: 'tfa.desactivar@correo.cl' } })).twoFactorEnabled,
    ).toBe(true);
  });

  it('los códigos malos al confirmar también cuentan', async () => {
    const token = await sessionOf('tfa.confirmar@correo.cl');
    const { body } = await enable(token, { password: PASSWORD }).expect(200);
    const wrong = totp(body.secret) === '000000' ? '111111' : '000000';
    for (let i = 0; i < LOGIN_LOCK.MAX_ATTEMPTS - 1; i += 1) {
      await confirm(token, wrong).expect(401);
    }
    await confirm(token, wrong).expect(429);
    await confirm(token, totp(body.secret)).expect(429);
  });
});

describe('enlaces de un solo uso y enlaces de recuperación vigentes (auditoría)', () => {
  const resetToken = () =>
    new URL(sentEmails.filter((m) => m.kind === 'passwordReset').at(-1).url).searchParams.get(
      'token',
    );
  const resetMails = () => sentEmails.filter((m) => m.kind === 'passwordReset');
  const forgot = (email) => agent().post('/api/v1/auth/password/forgot').send({ email });
  const reset = (token, password) =>
    agent()
      .post('/api/v1/auth/password/reset')
      .send({ token, password, confirmPassword: password });
  async function ageResetClock(email) {
    await User.update(
      { codeRequestedAt: new Date(Date.now() - 2 * 60 * 1000) },
      { where: { email } },
    );
  }

  it('el enlace de recuperación lo consume una sola solicitud aunque lleguen juntas', async () => {
    await registerVerified('uso.unico@correo.cl');
    await forgot('uso.unico@correo.cl').expect(200);
    const token = resetToken();
    const responses = await Promise.all(
      ['Nueva#Clave01', 'Nueva#Clave02', 'Nueva#Clave03', 'Nueva#Clave04'].map((p) =>
        reset(token, p),
      ),
    );
    expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
    expect(responses.filter((r) => r.status === 401)).toHaveLength(3);
  });

  it('el enlace de activación de un conductor lo consume una sola solicitud aunque lleguen juntas', async () => {
    const driverUser = await User.create({
      role: 'DRIVER',
      name: 'Conductor Paralelo',
      email: 'paralelo@voybus.cl',
      authProvider: 'EMAIL',
      passwordHash: null,
      termsAcceptedAt: now(),
    });
    await Driver.create({ userId: driverUser.id, rut: '22222222-2' });
    await createDriverActivation({ user: driverUser });
    const token = new URL(sentEmails.at(-1).url).searchParams.get('token');
    const activate = (password) =>
      agent().post('/api/v1/auth/activate').send({ token, password, confirmPassword: password });
    const responses = await Promise.all(
      ['Conductor#101', 'Conductor#102', 'Conductor#103'].map(activate),
    );
    expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
  });

  it('un enlace de recuperación pendiente no sobrevive a un cambio de contraseña', async () => {
    await registerVerified('enlace.viejo@correo.cl');
    const session = (await login('enlace.viejo@correo.cl')).body.token;
    await forgot('enlace.viejo@correo.cl').expect(200);
    const stale = resetToken();

    await agent()
      .post('/api/v1/auth/password/change')
      .set('Authorization', `Bearer ${session}`)
      .send({
        currentPassword: PASSWORD,
        password: 'Cambio#Clave77',
        confirmPassword: 'Cambio#Clave77',
      })
      .expect(200);
    await reset(stale, 'Intruso#Clave99').expect(401);
    await login('enlace.viejo@correo.cl', 'Intruso#Clave99').then((r) =>
      expect(r.status).toBe(401),
    );
    await login('enlace.viejo@correo.cl', 'Cambio#Clave77').then((r) => expect(r.status).toBe(200));
  });

  it('ni un cambio de correo confirmado ni un reset de 2FA dejan vivo el enlace', async () => {
    await registerVerified('enlace.correo@correo.cl');
    const session = (await login('enlace.correo@correo.cl')).body.token;
    await forgot('enlace.correo@correo.cl').expect(200);
    const stale = resetToken();
    await agent()
      .put('/api/v1/me/email')
      .set('Authorization', `Bearer ${session}`)
      .send({ newEmail: 'enlace.nuevo@correo.cl', password: PASSWORD })
      .expect(200);
    await agent()
      .post('/api/v1/me/email/verify')
      .set('Authorization', `Bearer ${session}`)
      .send({ code: sentEmails.at(-1).code })
      .expect(200);
    await reset(stale, 'Intruso#Clave99').expect(401);
  });

  it('dos solicitudes de recuperación dentro de la espera envían un solo correo y no invalidan el enlace', async () => {
    await registerVerified('olvido.espera@correo.cl');
    const before = resetMails().length;
    await forgot('olvido.espera@correo.cl').expect(200);
    const first = resetToken();
    const second = await forgot('olvido.espera@correo.cl').expect(200);
    expect(second.body.message).toBeTruthy();
    expect(resetMails()).toHaveLength(before + 1);
    // El primer enlace sigue valiendo.
    await reset(first, 'Nueva#Clave55').expect(200);
  });

  it('las solicitudes de recuperación simultáneas envían un solo correo', async () => {
    await registerVerified('olvido.paralelo@correo.cl');
    const before = resetMails().length;
    const responses = await Promise.all(
      Array.from({ length: 6 }, () => forgot('olvido.paralelo@correo.cl')),
    );
    expect(responses.every((r) => r.status === 200)).toBe(true);
    expect(resetMails()).toHaveLength(before + 1);
    // Pasada la espera vuelve a enviar.
    await ageResetClock('olvido.paralelo@correo.cl');
    await forgot('olvido.paralelo@correo.cl').expect(200);
    expect(resetMails()).toHaveLength(before + 2);
  });

  it('los reenvíos de código simultáneos tras la espera producen un solo correo y un código activo', async () => {
    const email = 'reenvio.paralelo@correo.cl';
    await agent()
      .post('/api/v1/auth/register')
      .send({
        name: 'Reenvío',
        email,
        password: PASSWORD,
        confirmPassword: PASSWORD,
        termsAccepted: true,
      })
      .expect(201);
    const user = await User.findOne({ where: { email } });
    await VerificationToken.update(
      { createdAt: new Date(Date.now() - 2 * 60 * 1000) },
      { where: { userId: user.id } },
    );
    const before = sentEmails.filter((m) => m.kind === 'verification').length;

    const responses = await Promise.all(
      Array.from({ length: 6 }, () => agent().post('/api/v1/auth/resend-code').send({ email })),
    );
    expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
    expect(responses.filter((r) => r.status === 429)).toHaveLength(5);
    expect(sentEmails.filter((m) => m.kind === 'verification')).toHaveLength(before + 1);
    expect(
      await VerificationToken.count({
        where: { userId: user.id, type: 'EMAIL_VERIFICATION', usedAt: null },
      }),
    ).toBe(1);
  });
});

describe('sesión creada por un ingreso que coincide con un cambio de contraseña (auditoría)', () => {
  it('cada cambio de contraseña sube la versión del usuario', async () => {
    await registerVerified('version.sube@correo.cl');
    const token = (await login('version.sube@correo.cl')).body.token;
    const before = (await User.findOne({ where: { email: 'version.sube@correo.cl' } }))
      .passwordVersion;
    await agent()
      .post('/api/v1/auth/password/change')
      .set('Authorization', `Bearer ${token}`)
      .send({
        currentPassword: PASSWORD,
        password: 'Cambio#Clave88',
        confirmPassword: 'Cambio#Clave88',
      })
      .expect(200);
    const after = (await User.findOne({ where: { email: 'version.sube@correo.cl' } }))
      .passwordVersion;
    expect(after).toBe(before + 1);
  });

  it('un ingreso que ya comprobó la contraseña no obtiene una sesión válida tras el cambio', async () => {
    await registerVerified('version.carrera@correo.cl');
    const owner = (await login('version.carrera@correo.cl')).body.token;

    // El ingreso del intruso se detiene justo después de leer al usuario, dentro de la
    // comparación de la contraseña; mientras tanto el dueño cambia la contraseña.
    const realCompare = bcrypt.compare.bind(bcrypt);
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    let blocked;
    const reached = new Promise((resolve) => {
      blocked = resolve;
    });
    let first = true;
    const compare = vi.spyOn(bcrypt, 'compare').mockImplementation(async (...args) => {
      if (first) {
        first = false;
        const result = await realCompare(...args);
        blocked();
        await gate;
        return result;
      }
      return realCompare(...args);
    });

    try {
      const intruder = login('version.carrera@correo.cl');
      await reached;
      await agent()
        .post('/api/v1/auth/password/change')
        .set('Authorization', `Bearer ${owner}`)
        .send({
          currentPassword: PASSWORD,
          password: 'Rotada#Clave11',
          confirmPassword: 'Rotada#Clave11',
        })
        .expect(200);
      release();
      const response = await intruder;
      expect(response.status).toBe(200);
      // La sesión nació con la versión vieja: no sirve.
      await agent()
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${response.body.token}`)
        .expect(401);
    } finally {
      compare.mockRestore();
    }
  });
});
