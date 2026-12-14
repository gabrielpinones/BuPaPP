import bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import {
  ACTIVATION_LINK_HOURS,
  BCRYPT_ROUNDS,
  PASSWORD_RESET_LINK_MINUTES,
  RECOVERY_SMS_CODE,
  VERIFICATION_CODE,
} from '../../config/constants.js';
import { logger } from '../../config/logger.js';
import { sequelize } from '../../db/connection.js';
import { User, Session, Preference, PushToken } from '../../db/models/index.js';
import { AppError, ConflictError, UnauthorizedError } from '../../shared/errors.js';
import { signTwoFactorPendingToken, signUserToken, verifyToken } from '../../shared/jwt.js';
import {
  sendDriverActivationEmail,
  sendPasswordResetEmail,
  sendVerificationCodeEmail,
} from '../../shared/mailer.js';
import { assertSmsAvailable, sendSmsCode } from '../../shared/sms.js';
import { disconnectSession, disconnectUser } from '../../realtime/index.js';
import {
  assertNotLocked,
  assertResendWaitOver,
  assertValidCode,
  claimCodeRequest,
  claimToken,
  clearFailedAttempts,
  consumeValidCode,
  createCodeToken,
  createLinkToken,
  deactivatePreviousTokens,
  failAttempt,
  findActiveToken,
  findLinkToken,
  releaseAttempt,
  reserveAttempt,
  verifyCredential,
} from './credentials.js';
import { toPublicUser } from './serializers.js';
import { assertTotpCode } from './twoFactor.service.js';

// Servicio de autenticación y cuentas (ACC-01 a ACC-04, C07 a C24).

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

// ---------- sesiones ----------

async function createSession(user) {
  const { token, jti, expiresAt } = signUserToken(user);
  // La versión de la contraseña con la que se autenticó: si cambia mientras el ingreso
  // termina, la sesión nace vieja y se rechaza (middlewares/auth.js).
  await Session.create({ userId: user.id, jti, expiresAt, passwordVersion: user.passwordVersion });
  return { token, expiresAt };
}

// Primer paso de toda transacción que cambia credenciales: bloquea la fila del
// usuario antes que sus tokens y sesiones. Todos los flujos toman los locks en
// este orden (usuario → token → sesiones → tokens de recuperación); si no, uno
// que reclama el token y luego escribe al usuario se cruza en PostgreSQL con
// otro que hace lo inverso.
// Devuelve la fila bloqueada: se escribe sobre ella, no sobre el objeto leído antes
// de la transacción, para que passwordVersion parta del valor actual.
const lockUser = (userId, transaction) =>
  User.findByPk(userId, { transaction, lock: transaction.LOCK.NO_KEY_UPDATE });

// Recibe el hash ya calculado: bcrypt tarda unos 250 ms y no debe correr con la
// transacción abierta (retiene filas y, en SQLite, la cola de transacciones).
async function setNewPassword(user, passwordHash, transaction) {
  user.passwordHash = passwordHash;
  user.passwordVersion += 1;
  await user.save({ transaction });
}

// Los tokens de push mueren con la sesión que los registró: si no, un dispositivo
// que perdió el acceso seguiría recibiendo los avisos de la cuenta. El dispositivo
// legítimo vuelve a registrar el suyo al iniciar sesión.
// Los enlaces y códigos de recuperación pendientes no sobreviven a un cambio de las
// credenciales: quien conserva un enlace viejo no puede cambiar la contraseña de una
// cuenta que su dueño acaba de asegurar.
// Dentro de una transacción, los sockets se cierran recién al confirmarla.
export async function revokeAllSessions(userId, { transaction } = {}) {
  await Session.update(
    { revokedAt: new Date() },
    { where: { userId, revokedAt: null }, transaction },
  );
  await deactivatePreviousTokens(userId, 'PASSWORD_RESET', { transaction });
  await PushToken.destroy({ where: { userId }, transaction });
  if (transaction) transaction.afterCommit(() => disconnectUser(userId));
  else disconnectUser(userId);
}

async function createUserBase({
  role,
  name,
  email,
  phone,
  authProvider,
  providerUserId,
  password,
  verifiedAt,
}) {
  const passwordHash = password ? await bcrypt.hash(password, BCRYPT_ROUNDS) : null;
  return sequelize.transaction(async (transaction) => {
    const user = await User.create(
      {
        role,
        name,
        email: email ?? null,
        phone: phone ?? null,
        authProvider,
        providerUserId: providerUserId ?? null,
        passwordHash,
        verifiedAt: verifiedAt ?? null,
        termsAcceptedAt: new Date(),
      },
      { transaction },
    );
    await Preference.create({ userId: user.id }, { transaction });
    return user;
  });
}

// El correo llega normalizado desde schemas.js; sin correo se busca por teléfono.
function findUserByContact({ email, phone }) {
  return email ? User.findOne({ where: { email } }) : User.findOne({ where: { phone } });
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
  await assertResendWaitOver(existing.id, type, 'registrarte de nuevo');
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
  const existing = await User.findOne({ where: { email } });
  if (existing && !isReclaimable(existing, 'EMAIL')) {
    throw new ConflictError('Ya existe una cuenta con ese correo');
  }

  const user = existing
    ? await reclaimUnverifiedAccount(existing, { name, password, type: 'EMAIL_VERIFICATION' })
    : await createUserBase({
        role: 'PASSENGER',
        name,
        email,
        authProvider: 'EMAIL',
        password,
      });
  const { code } = await createCodeToken({
    user,
    type: 'EMAIL_VERIFICATION',
    channel: 'EMAIL',
    minutes: VERIFICATION_CODE.TTL_MINUTES,
  });
  await sendVerificationCodeEmail({ to: email, code, purpose: 'EMAIL_VERIFICATION' });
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
  const user = await createUserBase({
    role: 'PASSENGER',
    name: profile.name,
    email: profile.email,
    authProvider: 'GOOGLE',
    providerUserId: profile.providerUserId,
    verifiedAt: new Date(),
  });
  const session = await createSession(user);
  return { user: toPublicUser(user), ...session, isNew: true };
}

// ---------- verificación de la cuenta (C12) ----------

export async function verifyAccount({ email, phone, code }) {
  const user = await findUserByContact({ email, phone });
  // Respuesta genérica: no revelamos si la cuenta existe (convención de seguridad).
  const notFound = new UnauthorizedError('El código no es válido');
  if (!user) throw notFound;
  const type = email ? 'EMAIL_VERIFICATION' : 'PHONE_VERIFICATION';
  const record = await findActiveToken(user.id, type);
  await consumeValidCode(record, code, { maxAttempts: VERIFICATION_CODE.MAX_ATTEMPTS });
  user.verifiedAt = new Date();
  await user.save();
  return { verified: true };
}

export async function resendCode({ email, phone }) {
  if (!email) assertSmsAvailable();
  const user = await findUserByContact({ email, phone });
  if (!user) return { sent: false }; // genérico
  if (user.verifiedAt) return { sent: false };
  const type = email ? 'EMAIL_VERIFICATION' : 'PHONE_VERIFICATION';
  await assertResendWaitOver(user.id, type, 'pedir otro código');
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
    ? sendVerificationCodeEmail({ to: email, code, purpose: type })
    : sendSmsCode({ to: phone, code, purpose: type });
  sendInBackground(sending, 'el código de verificación');
  return { sent: true };
}

// ---------- inicio de sesión (ACC-02, C13, C14) ----------

export async function login({ email, phone, password }) {
  const user = await findUserByContact({ email, phone });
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
  const user = await User.findOne({ where: { email } });
  // Respuesta genérica siempre (convención de seguridad).
  if (!user || user.authProvider !== 'EMAIL' || !user.verifiedAt) {
    return { sent: false };
  }
  // Dentro de la espera no se manda otro correo ni se invalida el enlace anterior: si
  // no, cualquiera podría inundar el buzón del dueño y renovar su enlace. La respuesta
  // es la misma de siempre.
  if (!(await claimCodeRequest(user.id))) return { sent: false };
  const url = await createLinkToken({
    user,
    type: 'PASSWORD_RESET',
    minutes: PASSWORD_RESET_LINK_MINUTES,
    path: '/api/v1/auth/password/reset',
  });
  sendInBackground(sendPasswordResetEmail({ to: email, url }), 'el correo de recuperación');
  return { sent: true };
}

export async function resetPasswordWithToken({ token, password }) {
  const invalid = new UnauthorizedError('El enlace no es válido o venció');
  const { record, user } = await findLinkToken('PASSWORD_RESET', token, invalid);
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  // Todo o nada: si algo falla a mitad, el enlace sigue sirviendo y nada cambió.
  await sequelize.transaction(async (transaction) => {
    const locked = await lockUser(user.id, transaction);
    // un solo uso (C19), también entre solicitudes simultáneas
    await claimToken(record, invalid, { transaction });
    await setNewPassword(locked, passwordHash, transaction);
    await revokeAllSessions(user.id, { transaction }); // al usarlo se revocan las sesiones (C19)
  });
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
  // El intento se cuenta fuera de la transacción: un código malo sigue contando.
  await assertValidCode(record, code, { maxAttempts: RECOVERY_SMS_CODE.MAX_ATTEMPTS });
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  await sequelize.transaction(async (transaction) => {
    const locked = await lockUser(user.id, transaction);
    await claimToken(record, generic, { transaction });
    await setNewPassword(locked, passwordHash, transaction);
    await revokeAllSessions(user.id, { transaction });
  });
  return { reset: true };
}

export async function changePassword(user, { currentPassword, password }) {
  // C18: mismo contador que el ingreso
  await verifyCredential(
    user,
    () => user.passwordHash && bcrypt.compare(currentPassword, user.passwordHash),
    'La contraseña actual no es correcta',
  );
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  await sequelize.transaction(async (transaction) => {
    const locked = await lockUser(user.id, transaction);
    await setNewPassword(locked, passwordHash, transaction);
    // C16: la sesión se revoca al cambiar la contraseña
    await revokeAllSessions(user.id, { transaction });
  });
  return { changed: true };
}

// ---------- activación de cuenta de conductor (C07) ----------

export async function activateDriver({ token, password }) {
  const invalid = new UnauthorizedError('El enlace de activación no es válido o venció');
  const { record, user } = await findLinkToken('ACCOUNT_ACTIVATION', token, invalid);
  if (user.role !== 'DRIVER') throw invalid;
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  await sequelize.transaction(async (transaction) => {
    const locked = await lockUser(user.id, transaction);
    // un solo uso, también entre solicitudes simultáneas
    await claimToken(record, invalid, { transaction });
    locked.passwordHash = passwordHash;
    if (!locked.verifiedAt) locked.verifiedAt = new Date(); // el enlace llegó a su correo
    await locked.save({ transaction });
  });
  return { activated: true };
}

// Helper para la Fase 6 (admin): crea el enlace de activación de un conductor.
export async function createDriverActivation({ user }) {
  const url = await createLinkToken({
    user,
    type: 'ACCOUNT_ACTIVATION',
    minutes: ACTIVATION_LINK_HOURS * 60,
    path: '/api/v1/auth/activate',
  });
  await sendDriverActivationEmail({ to: user.email, url });
  return { url };
}
