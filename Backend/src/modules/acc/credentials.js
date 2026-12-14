import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { Op } from 'sequelize';
import { LOGIN_LOCK, RECOVERY_SMS_CODE, VERIFICATION_CODE } from '../../config/constants.js';
import { env } from '../../config/env.js';
import { User, VerificationToken } from '../../db/models/index.js';
import { AppError, UnauthorizedError } from '../../shared/errors.js';

// Tokens, códigos y enlaces de un solo uso, y bloqueo por intentos (C10, C12, C14, C18, C20).

export const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const safeEqual = (a, b) => {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && timingSafeEqual(ba, bb);
};

// ---------- tokens de verificación y recuperación ----------

export function generateNumericCode(length) {
  return String(randomInt(0, 10 ** length)).padStart(length, '0');
}

// Invalida los tokens del mismo tipo que sigan activos: solo el último
// código vigente, sin borrar historial.
export async function deactivatePreviousTokens(userId, type, { transaction } = {}) {
  await VerificationToken.update(
    { usedAt: new Date() },
    { where: { userId, type, usedAt: null }, transaction },
  );
}

export async function createCodeToken({ user, type, channel, minutes }) {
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

export async function findActiveToken(userId, type) {
  return VerificationToken.findOne({
    where: { userId, type, usedAt: null },
    order: [['id', 'DESC']],
  });
}

// Espera de VERIFICATION_CODE.RESEND_SECONDS desde el último código activo del tipo:
// lanza 429 con los segundos que faltan, completando el mensaje con `action`.
export async function assertResendWaitOver(userId, type, action) {
  const previous = await findActiveToken(userId, type);
  if (!previous) return;
  const elapsed = (Date.now() - previous.createdAt.getTime()) / 1000;
  if (elapsed < VERIFICATION_CODE.RESEND_SECONDS) {
    const wait = Math.ceil(VERIFICATION_CODE.RESEND_SECONDS - elapsed);
    throw new AppError(429, 'RESEND_TOO_SOON', `Espera ${wait} s antes de ${action}`);
  }
}

// Enlace de un solo uso enviado por correo: el token viaja en la URL y solo se guarda su hash.
export async function createLinkToken({ user, type, minutes, path }) {
  const rawToken = randomBytes(32).toString('hex');
  await deactivatePreviousTokens(user.id, type);
  await VerificationToken.create({
    userId: user.id,
    type,
    channel: 'EMAIL',
    tokenHash: sha256(rawToken),
    expiresAt: new Date(Date.now() + minutes * 60 * 1000),
  });
  return `${env.PUBLIC_BASE_URL}${path}?token=${rawToken}`;
}

// Token vigente de un enlace y su usuario; lanza `invalid` si falta alguno o venció.
export async function findLinkToken(type, token, invalid) {
  const record = await VerificationToken.findOne({
    where: { type, tokenHash: sha256(token), usedAt: null },
  });
  if (!record) throw invalid;
  if (record.expiresAt <= new Date()) throw invalid;
  const user = await User.findByPk(record.userId);
  if (!user) throw invalid;
  return { record, user };
}

// Reclama un token de un solo uso con una actualización condicional: si dos
// solicitudes presentan el mismo enlace a la vez, solo una lo consume y la otra
// recibe `invalid`. Hay que reclamarlo antes de actuar con él (guardar la
// contraseña, activar la cuenta), no después de leerlo.
export async function claimToken(record, invalid, { transaction } = {}) {
  const [claimed] = await VerificationToken.update(
    { usedAt: new Date() },
    { where: { id: record.id, usedAt: null }, transaction },
  );
  if (claimed === 0) throw invalid;
}

// Reloj de la espera de VERIFICATION_CODE.RESEND_SECONDS entre correos y SMS de
// códigos o enlaces de una cuenta. Se reclama con una actualización condicional,
// así que de N solicitudes simultáneas solo una pasa. Devuelve si la reclamó.
export async function claimCodeRequest(userId) {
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

// Valida el código de un token sin consumirlo: vigencia e intentos (C10, C12, C20).
// Si no es correcto lanza UnauthorizedError. El intento queda contado aunque lo
// que siga falle: quien consume el token dentro de una transacción lo valida antes.
export async function assertValidCode(record, code, { maxAttempts }) {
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
}

// Valida el código y lo marca usado (un solo uso: si dos solicitudes aciertan a la
// vez, solo una lo marca). Devuelve el token; si no, lanza UnauthorizedError.
export async function consumeValidCode(record, code, { maxAttempts }) {
  await assertValidCode(record, code, { maxAttempts });
  await claimToken(record, new UnauthorizedError('El código no es válido'));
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
export async function releaseAttempt(userId) {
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

// Comprueba una credencial dentro del contador de intentos: reserva el cupo, evalúa
// `isValid` y, si falla, lo cuenta y lanza 401 con `message`; si acierta, limpia el contador.
export async function verifyCredential(user, isValid, message) {
  assertNotLocked(user);
  const attempt = await reserveAttempt(user.id);
  if (!(await isValid())) {
    await failAttempt(user.id, attempt);
    throw new UnauthorizedError(message);
  }
  await clearFailedAttempts(user.id);
}
