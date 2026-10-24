import { Driver, Shift, Trip, User } from '../../db/models/index.js';
import { sequelize } from '../../db/connection.js';
import { logger } from '../../config/logger.js';
import { AppError, ConflictError, NotFoundError } from '../../shared/errors.js';
import { parsePagination, toPagedList } from '../../shared/pagination.js';
import { createDriverActivation, normalizeEmail, revokeAllSessions } from '../acc/auth.service.js';
import { cancelShiftsCascade, findBlockingShifts, publishRequestEvents } from './shared.service.js';

// Cuentas y conductores (C07, C13, C26, C71, C72). Deshabilitar revoca las
// sesiones y conserva los registros; si hay turnos abiertos, la API responde
// 409 con la lista y los cancela con force=true.

export function serializeDriver(driver) {
  const user = driver.User;
  return {
    driverId: driver.userId,
    rut: driver.rut,
    name: user.name,
    email: user.email,
    phone: user.phone,
    accountStatus: user.status,
    twoFactorEnabled: user.twoFactorEnabled,
    verifiedAt: user.verifiedAt,
    createdAt: user.createdAt,
  };
}

export async function listDrivers(query) {
  const { page, pageSize, limit, offset } = parsePagination(query);
  const where = {};
  if (query.status) where.status = query.status;
  const { rows, count } = await Driver.findAndCountAll({
    include: [{ model: User, required: true, where }],
    order: [[{ model: User }, 'name', 'ASC']],
    limit,
    offset,
    distinct: true,
  });
  return toPagedList(rows.map(serializeDriver), count, { page, pageSize });
}

export async function getDriver(driverUserId) {
  const driver = await Driver.findByPk(driverUserId, {
    include: [{ model: User, required: true }],
  });
  if (!driver) throw new NotFoundError('El conductor no existe');
  const shifts = await Shift.findAll({
    where: { driverId: driver.userId, status: ['SCHEDULED', 'IN_PROGRESS'] },
    order: [['scheduledStart', 'ASC']],
    include: [{ model: Trip, separate: true, order: [['sequence', 'ASC']] }],
  });
  return { ...serializeDriver(driver), shifts };
}

export async function createDriver({ name, email, rut, phone }, adminUser) {
  const normalized = normalizeEmail(email);
  const [emailTaken, rutTaken] = await Promise.all([
    User.findOne({ where: { email: normalized } }),
    Driver.findOne({ where: { rut } }),
  ]);
  if (emailTaken) throw new ConflictError('Ya existe una cuenta con ese correo');
  if (rutTaken) throw new ConflictError('Ya existe un conductor con ese RUT');
  const user = await User.create({
    role: 'DRIVER',
    name,
    email: normalized,
    phone: phone ?? null,
    authProvider: 'EMAIL',
    passwordHash: null, // la fija con el enlace de activación (C07)
    termsAcceptedAt: new Date(),
  });
  await Driver.create({ userId: user.id, rut });
  const activation = await createDriverActivation({ user });
  logger.info(`Conductor creado por admin ${adminUser.id}: ${user.id} (${rut})`);
  return {
    ...serializeDriver(await Driver.findByPk(user.id, { include: [User] })),
    activationSent: true,
    activationUrl: activation.url,
  };
}

export async function updateDriver(driverUserId, { name, rut, phone }) {
  const driver = await Driver.findByPk(driverUserId, {
    include: [{ model: User, required: true }],
  });
  if (!driver) throw new NotFoundError('El conductor no existe');
  if (rut && rut !== driver.rut) {
    const taken = await Driver.findOne({ where: { rut } });
    if (taken) throw new ConflictError('Ya existe un conductor con ese RUT');
    driver.rut = rut;
    await driver.save();
  }
  if (name !== undefined) driver.User.name = name;
  if (phone !== undefined) driver.User.phone = phone;
  await driver.User.save();
  return serializeDriver(await Driver.findByPk(driverUserId, { include: [User] }));
}

// Deshabilitar una cuenta (C26). Para conductores con turnos abiertos aplica
// C71: 409 con la lista, o force=true para cancelarlos.
export async function setUserEnabled(targetUserId, enabled, { force }, adminUser) {
  if (Number(targetUserId) === adminUser.id) {
    throw new ConflictError('No puedes deshabilitar tu propia cuenta');
  }
  const user = await User.findByPk(targetUserId);
  if (!user) throw new NotFoundError('La cuenta no existe');
  if (enabled) {
    if (user.status === 'ACTIVE') throw new ConflictError('La cuenta ya está habilitada');
    await user.update({ status: 'ACTIVE' });
    return { id: user.id, status: 'ACTIVE' };
  }

  const driver = await Driver.findByPk(user.id);
  let events = [];
  let hadBlocking = false;
  if (driver) {
    const blocking = await findBlockingShifts({ driverId: driver.userId });
    if (blocking.length > 0 && !force) {
      throw conflictWithAffectedShifts(blocking);
    }
    if (blocking.length > 0) {
      hadBlocking = true;
      await sequelize.transaction(async (transaction) => {
        events = await cancelShiftsCascade(
          blocking.map((shift) => shift.id),
          { transaction },
        );
      });
      publishRequestEvents(events);
    }
  }
  await user.update({ status: 'DISABLED' });
  await revokeAllSessions(user.id); // C26: no inicia sesión y se revocan las sesiones
  logger.info(`Cuenta ${user.id} deshabilitada por admin ${adminUser.id}`);
  return { id: user.id, status: 'DISABLED', cancelledShifts: hadBlocking };
}

function conflictWithAffectedShifts(shifts) {
  return new AppError(
    409,
    'SHIFTS_IN_PROGRESS',
    'Tiene turnos abiertos; revísalos o confirma con force=true',
    {
      affected: shifts.map((shift) => ({
        shiftId: shift.id,
        driverId: shift.driverId,
        status: shift.status,
        scheduledStart: shift.scheduledStart,
        scheduledEnd: shift.scheduledEnd,
      })),
    },
  );
}

// Restablece la verificación en dos pasos (C13). El modelo no tiene tabla de
// auditoría: la acción queda registrada en los logs del servidor (sin secretos).
export async function resetTwoFactor(targetUserId, adminUser) {
  const user = await User.findByPk(targetUserId);
  if (!user) throw new NotFoundError('La cuenta no existe');
  if (!user.twoFactorEnabled && !user.twoFactorSecret) {
    throw new ConflictError('La cuenta no tiene verificación en dos pasos activada');
  }
  await user.update({ twoFactorEnabled: false, twoFactorSecret: null });
  logger.info(`2FA restablecida por admin ${adminUser.id} a la cuenta ${user.id} (C13)`);
  return { id: user.id, twoFactorEnabled: false };
}
