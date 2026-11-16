import { Op } from 'sequelize';
import { UNVERIFIED_ACCOUNT_HOURS } from '../../config/constants.js';
import { sequelize } from '../../db/connection.js';
import {
  Notification,
  Preference,
  PushToken,
  Session,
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
