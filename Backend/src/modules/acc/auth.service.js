import bcrypt from 'bcrypt';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { Op } from 'sequelize';
import {
  ACTIVATION_LINK_HOURS,
  BCRYPT_ROUNDS,
  LOGIN_LOCK,
  PASSWORD_RESET_LINK_MINUTES,
  RECOVERY_SMS_CODE,
  VERIFICATION_CODE,
} from '../../config/constants.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { User, Session, Preference, PushToken, VerificationToken } from '../../db/models/index.js';
import { AppError, ConflictError, UnauthorizedError } from '../../shared/errors.js';
import { signTwoFactorPendingToken, signUserToken, verifyToken } from '../../shared/jwt.js';
import {
  sendDriverActivationEmail,
  sendPasswordResetEmail,
  sendVerificationCodeEmail,
} from '../../shared/mailer.js';
import { assertSmsAvailable, sendSmsCode } from '../../shared/sms.js';
import {
  decryptSecret,
  encryptSecret,
  generateTotpSecret,
  totpKeyUri,
  verifyTotp,
} from '../../shared/totp.js';
import { disconnectSession, disconnectUser } from '../../realtime/index.js';
import { toPublicUser } from './serializers.js';

// Servicio de autenticación y cuentas (ACC-01 a ACC-04, C07 a C24).

export const sha256 = (value) => createHash('sha256').update(value).digest('hex');
export const safeEqual = (a, b) => {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && timingSafeEqual(ba, bb);
};

export const normalizeEmail = (value) => value.trim().toLowerCase();

const GENERIC_CREDENTIALS_MESSAGE = 'Correo/teléfono o contraseña incorrectos';

// Hash de una contraseña que nadie conoce, con el costo de las reales. El ingreso
// lo compara cuando la cuenta no existe o no tiene contraseña (Google), para que
// tarde lo mismo que con una cuenta normal y no delate cuáles existen. Se calcula
// al cargar el módulo, en segundo plano.
const DUMMY_PASSWORD_HASH = bcrypt.hash(randomBytes(16).toString('hex'), BCRYPT_ROUNDS);

// Envía sin esperar la respuesta: en los flujos que no revelan si la cuenta existe,
// esperar el envío haría más lenta justo la respuesta de las cuentas que existen.
// El mailer ya no lanza errores; un proveedor de SMS futuro podría, y se registra.
function sendInBackground(sending, what) {
  sending.catch((err) => logger.error(`No se pudo enviar ${what}: ${err.message}`));
}

// ---------- tokens de verificación y recuperación ----------

function generateNumericCode(length) {
  return String(randomInt(0, 10 ** length)).padStart(length, '0');
}

// Invalida los tokens del mismo tipo que sigan activos: solo el último
// código vigente, sin borrar historial.
async function deactivatePreviousTokens(userId, type) {
  await VerificationToken.update(
    { usedAt: new Date() },
    { where: { user_id: userId, type, usedAt: null } },
  );
}

async function createCodeToken({ user, type, channel, minutes }) {
  await deactivatePreviousTokens(user.id, type);
  const code = generateNumericCode(
    type === 'PASSWORD_RESET' && channel === 'SMS'
      ? RECOVERY_SMS_CODE.LENGTH
      : VERIFICATION_CODE.LENGTH,
  );
  const expiresAt = new Date(Date.now() + minutes * 60 * 1000);
  const record = await VerificationToken.create({
    userId: user.id,
    type,
    channel,
    tokenHash: sha256(code),
    expiresAt,
  });
  return { code, record, expiresAt };
}

async function findActiveToken(userId, type) {
  return VerificationToken.findOne({
    where: { userId, type, usedAt: null },
    order: [['id', 'DESC']],
  });
}

// Reclama un token de un solo uso con una actualización condicional: si dos
// solicitudes presentan el mismo enlace a la vez, solo una lo consume y la otra
// recibe `invalid`. Hay que reclamarlo antes de actuar con él (guardar la
// contraseña, activar la cuenta), no después de leerlo.
async function claimToken(record, invalid) {
  const [claimed] = await VerificationToken.update(
    { usedAt: new Date() },
    { where: { id: record.id, usedAt: null } },
  );
  if (claimed === 0) throw invalid;
}

// Reloj de la espera de VERIFICATION_CODE.RESEND_SECONDS entre correos y SMS de
// códigos o enlaces de una cuenta. Se reclama con una actualización condicional,
// así que de N solicitudes simultáneas solo una pasa. Devuelve si la reclamó.
async function claimCodeRequest(userId) {
  const resendAfter = new Date(Date.now() - VERIFICATION_CODE.RESEND_SECONDS * 1000);
  const [claimed] = await User.update(
    { codeRequestedAt: new Date() },
    {
      where: {
        id: userId,
        [Op.or]: [{ codeRequestedAt: null }, { codeRequestedAt: { [Op.lte]: resendAfter } }],
      },
    },
  );
  return claimed === 1;
}

// Reserva un intento del código antes de compararlo, con una actualización
// condicional atómica (compara y cambia el contador que leyó, y reintenta si
// otra solicitud se adelantó). Leer el contador, comparar y escribirlo después
// dejaba que una ráfaga probara muchos códigos con el contador en 1. Devuelve el
// número de intento reservado, o null si no quedan o el token ya se usó.
async function reserveCodeAttempt(recordId, maxAttempts) {
  for (let retry = 0; retry < maxAttempts * 4; retry += 1) {
    const current = await VerificationToken.findByPk(recordId, {
      attributes: ['id', 'attempts', 'usedAt'],
    });
    if (!current || current.usedAt !== null || current.attempts >= maxAttempts) return null;
    const [reserved] = await VerificationToken.update(
      { attempts: current.attempts + 1 },
      { where: { id: recordId, usedAt: null, attempts: current.attempts } },
    );
    if (reserved === 1) return current.attempts + 1;
  }
  return null;
}

// Valida el código de un token: vigencia, intentos y un solo uso (C10, C12, C20).
// Si es correcto lo marca usado y devuelve el token; si no, lanza UnauthorizedError.
export async function assertCodeValid(record, code, { maxAttempts }) {
  const generic = new UnauthorizedError('El código no es válido');
  const exhausted = new UnauthorizedError('Agotaste los intentos; pide un código nuevo');
  if (!record || record.usedAt !== null) throw generic;
  if (record.expiresAt <= new Date()) {
    throw new UnauthorizedError('El código venció; pide uno nuevo');
  }
  const attempt = await reserveCodeAttempt(record.id, maxAttempts);
  if (attempt === null) throw exhausted;
  if (!safeEqual(record.tokenHash, sha256(code))) {
    throw attempt >= maxAttempts ? exhausted : generic;
  }
  // Un solo uso: si dos solicitudes aciertan a la vez, solo una lo marca.
  const [claimed] = await VerificationToken.update(
    { usedAt: new Date() },
    { where: { id: record.id, usedAt: null } },
  );
  if (claimed === 0) throw generic;
  return record;
}

// ---------- bloqueo por intentos (C14, C18) ----------

function lockedRemainingMinutes(user) {
  if (!user.lockedUntil || user.lockedUntil <= new Date()) return 0;
  return Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
}

const lockedError = (minutes) =>
  new AppError(
    429,
    'ACCOUNT_LOCKED',
    `Cuenta bloqueada temporalmente; inténtalo de nuevo en ${minutes} min`,
  );

const lockUntil = () => new Date(Date.now() + LOGIN_LOCK.MINUTES * 60 * 1000);

export function assertNotLocked(user) {
  const remaining = lockedRemainingMinutes(user);
  if (remaining > 0) throw lockedError(remaining);
}

// Cada reintento de la reserva significa que otra solicitud avanzó el contador
// o el bloqueo, y eso solo puede pasar unas pocas veces antes de que todas vean
// el bloqueo; el tope evita un bucle sin fin si algo raro lo impidiera.
const RESERVE_MAX_RETRIES = LOGIN_LOCK.MAX_ATTEMPTS * 4;

// El contador de intentos fallidos cubre toda credencial del ingreso: la
// contraseña, el código 2FA y la contraseña actual al cambiarla (C14, C18).
// El intento se reserva ANTES de comparar la credencial, con una actualización
// condicional atómica (compare-and-swap sobre el contador leído y sobre el
// bloqueo): N solicitudes simultáneas ocupan N cupos distintos y solo las
// primeras LOGIN_LOCK.MAX_ATTEMPTS llegan a comparar; el resto recibe 429 sin
// que se evalúe su credencial. No usa transacciones: en SQLite, Sequelize no
// serializa las simultáneas (la base en memoria comparte una sola conexión),
// mientras que un UPDATE condicional es atómico en SQLite y en PostgreSQL.
export async function reserveAttempt(userId) {
  for (let retry = 0; retry < RESERVE_MAX_RETRIES; retry += 1) {
    const user = await User.findByPk(userId, {
      attributes: ['id', 'failedLoginAttempts', 'lockedUntil'],
    });
    assertNotLocked(user);
    const current = user.failedLoginAttempts;
    const attempt = current + 1;
    const unchanged = {
      id: userId,
      failedLoginAttempts: current,
      [Op.or]: [{ lockedUntil: null }, { lockedUntil: { [Op.lte]: new Date() } }],
    };
    if (attempt > LOGIN_LOCK.MAX_ATTEMPTS) {
      // Cupos agotados con intentos aún en curso: se bloquea ya, para que un
      // intento que nunca termine no deje el contador atascado.
      const [locked] = await User.update(
        { lockedUntil: lockUntil(), failedLoginAttempts: 0 },
        { where: unchanged },
      );
      if (locked === 1) throw lockedError(LOGIN_LOCK.MINUTES);
    } else {
      const [reserved] = await User.update({ failedLoginAttempts: attempt }, { where: unchanged });
      if (reserved === 1) return attempt;
    }
  }
  throw lockedError(LOGIN_LOCK.MINUTES);
}

// Credencial incorrecta: el último cupo bloquea la cuenta (la espera sustituye
// al contador); los anteriores solo se quedan contados y el llamador responde 401.
export async function failAttempt(userId, attempt) {
  if (attempt < LOGIN_LOCK.MAX_ATTEMPTS) return;
  await User.update(
    { lockedUntil: lockUntil(), failedLoginAttempts: 0 },
    { where: { id: userId } },
  );
  throw lockedError(LOGIN_LOCK.MINUTES);
}

// La credencial era correcta pero el ingreso no termina todavía (cuenta sin
// verificar, o 2FA pendiente): el cupo se devuelve y los fallos anteriores
// siguen contando.
async function releaseAttempt(userId) {
  await User.decrement('failedLoginAttempts', {
    where: { id: userId, failedLoginAttempts: { [Op.gt]: 0 } },
  });
}

// El ingreso terminó bien: el contador y el bloqueo vuelven a cero.
export async function clearFailedAttempts(userId) {
  await User.update(
    { failedLoginAttempts: 0, lockedUntil: null },
    {
      where: {
        id: userId,
        [Op.or]: [{ failedLoginAttempts: { [Op.ne]: 0 } }, { lockedUntil: { [Op.ne]: null } }],
      },
    },
  );
}

// ---------- sesiones ----------

async function createSession(user) {
  const { token, jti, expiresAt } = signUserToken(user);
  // La versión de la contraseña con la que se autenticó: si cambia mientras el ingreso
  // termina, la sesión nace vieja y se rechaza (middlewares/auth.js).
  await Session.create({ userId: user.id, jti, expiresAt, passwordVersion: user.passwordVersion });
  return { token, expiresAt };
}

// Los tokens de push mueren con la sesión que los registró: si no, un dispositivo
// que perdió el acceso seguiría recibiendo los avisos de la cuenta. El dispositivo
// legítimo vuelve a registrar el suyo al iniciar sesión.
// Los enlaces y códigos de recuperación pendientes no sobreviven a un cambio de las
// credenciales: quien conserva un enlace viejo no puede cambiar la contraseña de una
// cuenta que su dueño acaba de asegurar.
export async function invalidateResetLinks(userId) {
  await VerificationToken.update(
    { usedAt: new Date() },
    { where: { userId, type: 'PASSWORD_RESET', usedAt: null } },
  );
}

async function setNewPassword(user, password) {
  user.passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  user.passwordVersion += 1;
  await user.save();
}

export async function revokeAllSessions(userId) {
  await Session.update({ revokedAt: new Date() }, { where: { userId, revokedAt: null } });
  await invalidateResetLinks(userId);
  await PushToken.destroy({ where: { userId } });
  disconnectUser(userId);
}

async function createUserBase({
  role,
  name,
  email,
  phone,
  authProvider,
  providerUserId,
  password,
}) {
  const user = await User.create({
    role,
    name,
    email: email ? normalizeEmail(email) : null,
    phone: phone ?? null,
    authProvider,
    providerUserId: providerUserId ?? null,
    passwordHash: password ? await bcrypt.hash(password, BCRYPT_ROUNDS) : null,
    termsAcceptedAt: new Date(),
  });
  await Preference.create({ userId: user.id });
  return user;
}

// ---------- registro (ACC-01, C10, C11) ----------

// Una cuenta sin verificar no demuestra que su registrante sea el dueño del
// correo o del teléfono: quien lo registró primero lo reservaba y dejaba fuera a su
// dueño. Mientras no se verifique, un registro nuevo sobre el mismo identificador
// reemplaza nombre y contraseña y anula los códigos anteriores; si el mismo
// identificador se vuelve a registrar de inmediato responde 429, para que no sirva
// de ametralladora de correos. Al verificar quedan fijos.
function isReclaimable(existing, authProvider) {
  return (
    existing.verifiedAt === null &&
    existing.role === 'PASSENGER' &&
    existing.authProvider === authProvider &&
    existing.status === 'ACTIVE'
  );
}

async function reclaimUnverifiedAccount(existing, { name, password, type }) {
  const previous = await findActiveToken(existing.id, type);
  if (previous) {
    const elapsed = (Date.now() - previous.createdAt.getTime()) / 1000;
    if (elapsed < VERIFICATION_CODE.RESEND_SECONDS) {
      const wait = Math.ceil(VERIFICATION_CODE.RESEND_SECONDS - elapsed);
      throw new AppError(429, 'RESEND_TOO_SOON', `Espera ${wait} s antes de registrarte de nuevo`);
    }
  }
  const [claimed] = await User.update(
    {
      name,
      passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
      termsAcceptedAt: new Date(),
      failedLoginAttempts: 0,
      lockedUntil: null,
    },
    // Si otra solicitud la verificó mientras tanto, ya no es reemplazable.
    { where: { id: existing.id, verifiedAt: null } },
  );
  if (claimed === 0) throw new ConflictError('Ya existe una cuenta con ese identificador');
  return User.findByPk(existing.id);
}

export async function registerWithEmail({ name, email, password }) {
  const normalized = normalizeEmail(email);
  const existing = await User.findOne({ where: { email: normalized } });
  if (existing && !isReclaimable(existing, 'EMAIL')) {
    throw new ConflictError('Ya existe una cuenta con ese correo');
  }

  const user = existing
    ? await reclaimUnverifiedAccount(existing, { name, password, type: 'EMAIL_VERIFICATION' })
    : await createUserBase({
        role: 'PASSENGER',
        name,
        email: normalized,
        authProvider: 'EMAIL',
        password,
      });
  const { code } = await createCodeToken({
    user,
    type: 'EMAIL_VERIFICATION',
    channel: 'EMAIL',
    minutes: VERIFICATION_CODE.TTL_MINUTES,
  });
  await sendVerificationCodeEmail({ to: normalized, code, purpose: 'EMAIL_VERIFICATION' });
  return { user };
}

export async function registerWithPhone({ name, phone, password }) {
  assertSmsAvailable();
  const existing = await User.findOne({ where: { phone } });
  if (existing && !isReclaimable(existing, 'PHONE')) {
    throw new ConflictError('Ya existe una cuenta con ese teléfono');
  }

  const user = existing
    ? await reclaimUnverifiedAccount(existing, { name, password, type: 'PHONE_VERIFICATION' })
    : await createUserBase({
        role: 'PASSENGER',
        name,
        phone,
        authProvider: 'PHONE',
        password,
      });
  const { code } = await createCodeToken({
    user,
    type: 'PHONE_VERIFICATION',
    channel: 'SMS',
    minutes: VERIFICATION_CODE.TTL_MINUTES,
  });
  await sendSmsCode({ to: phone, code, purpose: 'PHONE_VERIFICATION' });
  return { user };
}

const accountDisabledError = () =>
  new AppError(403, 'ACCOUNT_DISABLED', 'La cuenta está deshabilitada; contacta al administrador');

function assertAccountActive(user) {
  if (user.status !== 'ACTIVE') throw accountDisabledError();
}

export async function registerOrLoginWithGoogle({ idToken, verifyGoogleIdToken }) {
  const profile = await verifyGoogleIdToken(idToken);
  const existing = await User.findOne({ where: { email: profile.email } });
  if (existing && existing.authProvider !== 'GOOGLE') {
    throw new ConflictError(
      'Ese correo ya tiene una cuenta registrada; inicia sesión con el método original',
      { method: existing.authProvider },
    );
  }
  if (existing) {
    assertAccountActive(existing);
    // La cuenta es de un identificador de Google (sub), no solo de un correo: un
    // correo reasignado a otra cuenta de Google no hereda la sesión de VoyBus.
    if (existing.providerUserId && existing.providerUserId !== profile.providerUserId) {
      throw new UnauthorizedError('Esta cuenta de Google no es la registrada para ese correo');
    }
    // La verificación en dos pasos vale también aquí: el ingreso termina en
    // loginWithTwoFactor, como el de contraseña, y no se crea sesión antes del código.
    if (existing.twoFactorEnabled) {
      return { twoFactorRequired: true, pendingToken: signTwoFactorPendingToken(existing) };
    }
    await clearFailedAttempts(existing.id);
    const session = await createSession(existing);
    return { user: toPublicUser(existing), ...session, isNew: false };
  }
  // Google verifica el correo: la cuenta queda verificada de inmediato.
  const user = await User.create({
    role: 'PASSENGER',
    name: profile.name,
    email: profile.email,
    authProvider: 'GOOGLE',
    providerUserId: profile.providerUserId,
    passwordHash: null,
    verifiedAt: new Date(),
    termsAcceptedAt: new Date(),
  });
  await Preference.create({ userId: user.id });
  const session = await createSession(user);
  return { user: toPublicUser(user), ...session, isNew: true };
}

// ---------- verificación de la cuenta (C12) ----------

export async function verifyAccount({ email, phone, code }) {
  const user = email
    ? await User.findOne({ where: { email: normalizeEmail(email) } })
    : await User.findOne({ where: { phone } });
  // Respuesta genérica: no revelamos si la cuenta existe (convención de seguridad).
  const notFound = new UnauthorizedError('El código no es válido');
  if (!user) throw notFound;
  const type = email ? 'EMAIL_VERIFICATION' : 'PHONE_VERIFICATION';
  const record = await findActiveToken(user.id, type);
  await assertCodeValid(record, code, { maxAttempts: VERIFICATION_CODE.MAX_ATTEMPTS });
  user.verifiedAt = new Date();
  await user.save();
  return { verified: true };
}

export async function resendCode({ email, phone }) {
  if (!email) assertSmsAvailable();
  const user = email
    ? await User.findOne({ where: { email: normalizeEmail(email) } })
    : await User.findOne({ where: { phone } });
  if (!user) return { sent: false }; // genérico
  if (user.verifiedAt) return { sent: false };
  const type = email ? 'EMAIL_VERIFICATION' : 'PHONE_VERIFICATION';
  const previous = await findActiveToken(user.id, type);
  if (previous) {
    const elapsed = (Date.now() - previous.createdAt.getTime()) / 1000;
    if (elapsed < VERIFICATION_CODE.RESEND_SECONDS) {
      const wait = Math.ceil(VERIFICATION_CODE.RESEND_SECONDS - elapsed);
      throw new AppError(429, 'RESEND_TOO_SOON', `Espera ${wait} s antes de pedir otro código`);
    }
  }
  // Solicitudes simultáneas: solo una reclama la espera y envía.
  if (!(await claimCodeRequest(user.id))) {
    throw new AppError(
      429,
      'RESEND_TOO_SOON',
      `Espera ${VERIFICATION_CODE.RESEND_SECONDS} s antes de pedir otro código`,
    );
  }
  const channel = email ? 'EMAIL' : 'SMS';
  const { code } = await createCodeToken({
    user,
    type,
    channel,
    minutes: VERIFICATION_CODE.TTL_MINUTES,
  });
  const sending = email
    ? sendVerificationCodeEmail({ to: normalizeEmail(email), code, purpose: type })
    : sendSmsCode({ to: phone, code, purpose: type });
  sendInBackground(sending, 'el código de verificación');
  return { sent: true };
}

// ---------- inicio de sesión (ACC-02, C13, C14) ----------

export async function login({ identifier, password }) {
  const normalized = identifier.includes('@') ? normalizeEmail(identifier) : identifier.trim();
  const user = await User.findOne({
    where: identifier.includes('@') ? { email: normalized } : { phone: normalized },
  });
  if (!user) {
    await bcrypt.compare(password, await DUMMY_PASSWORD_HASH);
    throw new UnauthorizedError(GENERIC_CREDENTIALS_MESSAGE);
  }

  assertNotLocked(user);
  const attempt = await reserveAttempt(user.id);
  const matches = await bcrypt.compare(password, user.passwordHash ?? (await DUMMY_PASSWORD_HASH));
  if (!user.passwordHash || !matches) {
    await failAttempt(user.id, attempt);
    throw new UnauthorizedError(GENERIC_CREDENTIALS_MESSAGE);
  }
  // El estado de la cuenta solo se dice a quien acertó la contraseña: antes de eso
  // serviría para averiguar qué correos pertenecen a cuentas deshabilitadas.
  if (user.status !== 'ACTIVE') {
    await releaseAttempt(user.id);
    throw accountDisabledError();
  }
  if (!user.verifiedAt) {
    await releaseAttempt(user.id);
    throw new AppError(
      403,
      'ACCOUNT_NOT_VERIFIED',
      'Tu cuenta no está verificada; revisa tu correo o teléfono para completar la verificación',
    );
  }

  if (user.twoFactorEnabled) {
    // Con 2FA el ingreso termina en loginWithTwoFactor: aquí no se borra el
    // contador, o quien conoce la contraseña alternaría login y códigos malos
    // sin llegar nunca al bloqueo (C13, C14).
    await releaseAttempt(user.id);
    return { twoFactorRequired: true, pendingToken: signTwoFactorPendingToken(user) };
  }
  await clearFailedAttempts(user.id);
  const session = await createSession(user);
  return { user: toPublicUser(user), ...session };
}

export async function loginWithTwoFactor({ pendingToken, code }) {
  const payload = verifyToken(pendingToken);
  if (!payload || payload.purpose !== '2fa') {
    throw new UnauthorizedError('La sesión de verificación venció; inicia sesión de nuevo');
  }
  const user = await User.findByPk(payload.sub);
  if (!user || user.status !== 'ACTIVE') {
    throw new UnauthorizedError('La cuenta no está disponible');
  }
  await assertTotpCode(user, code, 'El código de verificación no es válido');
  const session = await createSession(user);
  return { user: toPublicUser(user), ...session };
}

export async function logout(session) {
  session.revokedAt = new Date();
  await session.save();
  await PushToken.destroy({ where: { sessionId: session.id } });
  disconnectSession(session.jti);
  return { closed: true };
}

// ---------- recuperación y cambio de contraseña (ACC-04, C19, C20) ----------

export async function requestPasswordReset({ email }) {
  const user = await User.findOne({ where: { email: normalizeEmail(email) } });
  // Respuesta genérica siempre (convención de seguridad).
  if (!user || user.authProvider !== 'EMAIL' || !user.verifiedAt) {
    return { sent: false };
  }
  // Dentro de la espera no se manda otro correo ni se invalida el enlace anterior: si
  // no, cualquiera podría inundar el buzón del dueño y renovar su enlace. La respuesta
  // es la misma de siempre.
  if (!(await claimCodeRequest(user.id))) return { sent: false };
  const rawToken = randomBytes(32).toString('hex');
  await deactivatePreviousTokens(user.id, 'PASSWORD_RESET');
  await VerificationToken.create({
    userId: user.id,
    type: 'PASSWORD_RESET',
    channel: 'EMAIL',
    tokenHash: sha256(rawToken),
    expiresAt: new Date(Date.now() + PASSWORD_RESET_LINK_MINUTES * 60 * 1000),
  });
  const url = `${env.PUBLIC_BASE_URL}/api/v1/auth/password/reset?token=${rawToken}`;
  sendInBackground(
    sendPasswordResetEmail({ to: normalizeEmail(email), url }),
    'el correo de recuperación',
  );
  return { sent: true };
}

export async function resetPasswordWithToken({ token, password }) {
  const record = await VerificationToken.findOne({
    where: { type: 'PASSWORD_RESET', tokenHash: sha256(token), usedAt: null },
  });
  const invalid = new UnauthorizedError('El enlace no es válido o venció');
  if (!record) throw invalid;
  if (record.expiresAt <= new Date()) throw invalid;
  const user = await User.findByPk(record.userId);
  if (!user) throw invalid;
  await claimToken(record, invalid); // un solo uso (C19), también entre solicitudes simultáneas
  await setNewPassword(user, password);
  await revokeAllSessions(user.id); // al usarlo se revocan las sesiones (C19)
  return { reset: true };
}

export async function requestPhoneRecovery({ phone }) {
  assertSmsAvailable();
  const user = await User.findOne({ where: { phone } });
  if (!user || user.authProvider !== 'PHONE' || !user.verifiedAt) {
    return { sent: false };
  }
  if (!(await claimCodeRequest(user.id))) return { sent: false };
  const { code } = await createCodeToken({
    user,
    type: 'PASSWORD_RESET',
    channel: 'SMS',
    minutes: RECOVERY_SMS_CODE.TTL_MINUTES,
  });
  sendInBackground(
    sendSmsCode({ to: phone, code, purpose: 'PASSWORD_RESET' }),
    'el SMS de recuperación',
  );
  return { sent: true };
}

export async function confirmPhoneRecovery({ phone, code, password }) {
  const user = await User.findOne({ where: { phone } });
  const generic = new UnauthorizedError('El código no es válido');
  if (!user) throw generic;
  const record = await findActiveToken(user.id, 'PASSWORD_RESET');
  await assertCodeValid(record, code, { maxAttempts: RECOVERY_SMS_CODE.MAX_ATTEMPTS });
  await setNewPassword(user, password);
  await revokeAllSessions(user.id);
  return { reset: true };
}

export async function changePassword(user, { currentPassword, password }) {
  assertNotLocked(user);
  const attempt = await reserveAttempt(user.id); // C18: mismo contador que el ingreso
  if (!user.passwordHash || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    await failAttempt(user.id, attempt);
    throw new UnauthorizedError('La contraseña actual no es correcta');
  }
  await clearFailedAttempts(user.id);
  await setNewPassword(user, password);
  await revokeAllSessions(user.id); // C16: la sesión se revoca al cambiar la contraseña
  return { changed: true };
}

// ---------- activación de cuenta de conductor (C07) ----------

export async function activateDriver({ token, password }) {
  const record = await VerificationToken.findOne({
    where: { type: 'ACCOUNT_ACTIVATION', tokenHash: sha256(token), usedAt: null },
  });
  const invalid = new UnauthorizedError('El enlace de activación no es válido o venció');
  if (!record) throw invalid;
  if (record.expiresAt <= new Date()) throw invalid;
  const user = await User.findByPk(record.userId);
  if (!user || user.role !== 'DRIVER') throw invalid;
  await claimToken(record, invalid); // un solo uso, también entre solicitudes simultáneas
  user.passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  if (!user.verifiedAt) user.verifiedAt = new Date(); // el enlace llegó a su correo
  await user.save();
  return { activated: true };
}

// Helper para la Fase 6 (admin): crea el enlace de activación de un conductor.
export async function createDriverActivation({ user }) {
  const rawToken = randomBytes(32).toString('hex');
  await deactivatePreviousTokens(user.id, 'ACCOUNT_ACTIVATION');
  await VerificationToken.create({
    userId: user.id,
    type: 'ACCOUNT_ACTIVATION',
    channel: 'EMAIL',
    tokenHash: sha256(rawToken),
    expiresAt: new Date(Date.now() + ACTIVATION_LINK_HOURS * 60 * 60 * 1000),
  });
  const url = `${env.PUBLIC_BASE_URL}/api/v1/auth/activate?token=${rawToken}`;
  await sendDriverActivationEmail({ to: user.email, url });
  return { url };
}

// ---------- verificación en dos pasos (C13) ----------

// El código de un TOTP cuenta en el mismo contador y bloqueo que la contraseña del
// ingreso (C13, C14): sin eso, quien tiene una sesión prestada probaba códigos sin fin
// en confirmar o desactivar el factor.
async function assertTotpCode(user, code, message) {
  assertNotLocked(user);
  const attempt = await reserveAttempt(user.id);
  if (!user.twoFactorSecret || !verifyTotp(decryptSecret(user.twoFactorSecret), code)) {
    await failAttempt(user.id, attempt);
    throw new UnauthorizedError(message);
  }
  await clearFailedAttempts(user.id);
}

// Activar el factor exige autenticarse de nuevo: la contraseña (con el conteo de
// intentos del ingreso) o, en una cuenta de Google que no tiene contraseña, un ID token
// reciente de la misma cuenta. Con una sesión sola, quien la tuviera prestada podría
// dejar al dueño fuera de su cuenta.
async function assertFreshCredentials(user, { password, idToken, verifyGoogleIdToken }) {
  if (user.passwordHash) {
    if (!password) throw new UnauthorizedError('Confirma tu contraseña para continuar');
    assertNotLocked(user);
    const attempt = await reserveAttempt(user.id);
    if (!(await bcrypt.compare(password, user.passwordHash))) {
      await failAttempt(user.id, attempt);
      throw new UnauthorizedError('La contraseña no es correcta');
    }
    await clearFailedAttempts(user.id);
    return;
  }
  if (!idToken) throw new UnauthorizedError('Confirma tu cuenta de Google para continuar');
  const profile = await verifyGoogleIdToken(idToken);
  if (profile.providerUserId !== user.providerUserId) {
    throw new UnauthorizedError('Esta cuenta de Google no es la de tu sesión');
  }
}

export async function enableTwoFactor(user, credentials) {
  if (user.twoFactorEnabled)
    throw new ConflictError('La verificación en dos pasos ya está activada');
  await assertFreshCredentials(user, credentials);
  const secret = generateTotpSecret();
  user.twoFactorSecret = encryptSecret(secret);
  await user.save();
  return { secret, keyUri: totpKeyUri({ email: user.email ?? user.phone, secret }) };
}

export async function confirmTwoFactor(user, { code }) {
  if (user.twoFactorEnabled)
    throw new ConflictError('La verificación en dos pasos ya está activada');
  if (!user.twoFactorSecret) {
    throw new ConflictError('Primero solicita habilitar la verificación en dos pasos');
  }
  await assertTotpCode(user, code, 'El código del autenticador no es válido');
  user.twoFactorEnabled = true;
  await user.save();
  return { enabled: true };
}

export async function disableTwoFactor(user, { code }) {
  if (!user.twoFactorEnabled) {
    throw new ConflictError('La verificación en dos pasos no está activada');
  }
  await assertTotpCode(user, code, 'El código del autenticador no es válido');
  user.twoFactorEnabled = false;
  user.twoFactorSecret = null;
  await user.save();
  return { disabled: true };
}
