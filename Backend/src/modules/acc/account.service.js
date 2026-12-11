import bcrypt from 'bcrypt';
import { logger } from '../../config/logger.js';
import { sequelize } from '../../db/connection.js';
import {
  FavoriteLine,
  FavoriteStop,
  Linkage,
  Notification,
  Preference,
  PushToken,
  Session,
  StopRequest,
  User,
  VerificationToken,
} from '../../db/models/index.js';
import { disconnectUser, leaveTripRoom } from '../../realtime/index.js';
import { ForbiddenError, UnauthorizedError, ValidationError } from '../../shared/errors.js';
import { removePhoto } from '../../shared/uploads.js';
import { closeTripContext, publishRequestEvents } from '../via/stopRequestLifecycle.js';
import {
  assertNotLocked,
  failAttempt,
  releaseAttempt,
  reserveAttempt,
  verifyCredential,
} from './credentials.js';
import { assertTotpCode } from './twoFactor.service.js';

// Eliminación de la cuenta propia del pasajero. Las cuentas de conductor y de
// administrador tienen historial operativo (turnos, revisiones) y las gestiona un admin.

const missing = (path, message) => new ValidationError(message, [{ path, message }]);

// Revisa que vengan los campos que exige la cuenta antes de comprobar ninguno: así
// una solicitud incompleta no gasta intentos del bloqueo.
function assertRequiredFields(user, { password, idToken, code }) {
  if (user.authProvider === 'GOOGLE') {
    if (!idToken) throw missing('idToken', 'Confirma tu cuenta de Google para eliminarla');
  } else if (!password) {
    throw missing('password', 'Confirma tu contraseña para eliminar la cuenta');
  }
  if (user.twoFactorEnabled && !code) {
    throw missing('code', 'Ingresa el código de tu autenticador');
  }
}

// Con 2FA la contraseña correcta no limpia el contador: lo limpia el código. Si no,
// quien conoce la contraseña probaría códigos sin llegar nunca al bloqueo (C13, C14).
async function checkPasswordBeforeCode(user, password) {
  assertNotLocked(user);
  const attempt = await reserveAttempt(user.id);
  if (!(user.passwordHash && (await bcrypt.compare(password, user.passwordHash)))) {
    await failAttempt(user.id, attempt);
    throw new UnauthorizedError('La contraseña no es correcta');
  }
  await releaseAttempt(user.id);
}

// Cuenta de Google: un ID token reciente de la misma cuenta, como al activar el 2FA.
// Contraseña y código cuentan en el mismo contador y bloqueo que el ingreso.
async function reauthenticate(user, { password, idToken, code }, { verifyGoogleIdToken }) {
  if (user.authProvider === 'GOOGLE') {
    const profile = await verifyGoogleIdToken(idToken);
    if (profile.providerUserId !== user.providerUserId) {
      throw new UnauthorizedError('Esta cuenta de Google no es la de tu sesión');
    }
  } else if (user.twoFactorEnabled) {
    await checkPasswordBeforeCode(user, password);
  } else {
    await verifyCredential(
      user,
      () => user.passwordHash && bcrypt.compare(password, user.passwordHash),
      'La contraseña no es correcta',
    );
  }
  if (user.twoFactorEnabled) {
    await assertTotpCode(user, code, 'El código del autenticador no es válido');
  }
}

export async function deleteOwnAccount(user, body, deps) {
  if (user.role !== 'PASSENGER') {
    throw new ForbiddenError(
      'Las cuentas de conductor y administrador las gestiona un administrador',
    );
  }
  assertRequiredFields(user, body);
  await reauthenticate(user, body, deps);

  const userId = user.id;
  const photoUrl = user.photoUrl;
  const { events, tripIds } = await sequelize.transaction(async (transaction) => {
    const linkages = await Linkage.findAll({ where: { userId }, transaction });
    // Una vinculación activa se cierra como una desvinculación antes de borrarla: el
    // conductor recibe request:status CLOSED y deja de ver la parada solicitada.
    const closedEvents = [];
    const active = linkages.filter((linkage) => linkage.unlinkedAt === null);
    for (const linkage of active) {
      const { events: closed } = await closeTripContext({
        tripId: linkage.tripId,
        reason: 'UNLINKED',
        linkageId: linkage.id,
        transaction,
      });
      closedEvents.push(...closed);
    }
    const linkageId = linkages.map((linkage) => linkage.id);
    if (linkageId.length > 0) {
      await StopRequest.destroy({ where: { linkageId }, transaction });
      await Linkage.destroy({ where: { id: linkageId }, transaction });
    }
    for (const model of [
      Notification,
      FavoriteLine,
      FavoriteStop,
      Preference,
      PushToken,
      VerificationToken,
      Session,
    ]) {
      await model.destroy({ where: { userId }, transaction });
    }
    await User.destroy({ where: { id: userId }, transaction });
    return { events: closedEvents, tripIds: active.map((linkage) => linkage.tripId) };
  });

  publishRequestEvents(events);
  for (const tripId of tripIds) leaveTripRoom({ userId }, tripId);
  disconnectUser(userId);
  logger.info(`Cuenta ${userId} eliminada por su titular`);

  try {
    await removePhoto(photoUrl);
  } catch (err) {
    logger.warn(`No se pudo borrar la foto de la cuenta ${userId}: ${err.message}`);
  }
}
