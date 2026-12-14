import { Op } from 'sequelize';
import { GUEST_RETENTION_DAYS, UNVERIFIED_ACCOUNT_HOURS } from '../../config/constants.js';
import { sequelize } from '../../db/connection.js';
import {
  GuestSession,
  Linkage,
  Notification,
  Preference,
  PushToken,
  Session,
  StopRequest,
  User,
  VerificationToken,
} from '../../db/models/index.js';

// Cuentas de pasajero que nunca verificaron su correo o teléfono: tras
// UNVERIFIED_ACCOUNT_HOURS se borran junto con lo que cuelga de ellas. Sin sesión
// (el ingreso exige verificar) no tienen más datos que sus preferencias y códigos.
export async function purgeUnverifiedAccounts(now = new Date()) {
  const cutoff = new Date(now.getTime() - UNVERIFIED_ACCOUNT_HOURS * 60 * 60 * 1000);
  const stale = await User.findAll({
    where: {
      role: 'PASSENGER',
      verifiedAt: null,
      authProvider: { [Op.in]: ['EMAIL', 'PHONE'] },
      createdAt: { [Op.lt]: cutoff },
    },
    attributes: ['id'],
  });
  if (stale.length === 0) return 0;
  const userId = stale.map((user) => user.id);
  await sequelize.transaction(async (transaction) => {
    for (const model of [VerificationToken, Preference, Session, PushToken, Notification]) {
      await model.destroy({ where: { userId }, transaction });
    }
    await User.destroy({ where: { id: userId }, transaction });
  });
  return userId.length;
}

// Sesiones de invitado vencidas hace más de GUEST_RETENTION_DAYS: se borran con sus
// vinculaciones, solicitudes de parada, avisos y tokens de push.
export async function purgeExpiredGuestSessions(now = new Date()) {
  const cutoff = new Date(now.getTime() - GUEST_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const stale = await GuestSession.findAll({
    where: { expiresAt: { [Op.lt]: cutoff } },
    attributes: ['id'],
  });
  if (stale.length === 0) return 0;
  const guestSessionId = stale.map((guest) => guest.id);
  await sequelize.transaction(async (transaction) => {
    const linkages = await Linkage.findAll({
      where: { guestSessionId },
      attributes: ['id'],
      transaction,
    });
    const linkageId = linkages.map((linkage) => linkage.id);
    if (linkageId.length > 0) {
      await StopRequest.destroy({ where: { linkageId }, transaction });
      await Linkage.destroy({ where: { id: linkageId }, transaction });
    }
    for (const model of [Notification, PushToken]) {
      await model.destroy({ where: { guestSessionId }, transaction });
    }
    await GuestSession.destroy({ where: { id: guestSessionId }, transaction });
  });
  return guestSessionId.length;
}
