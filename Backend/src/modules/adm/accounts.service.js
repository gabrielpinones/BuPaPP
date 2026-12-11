import { Driver, Line, Route, Shift, Trip, User, Vehicle } from '../../db/models/index.js';
import { sequelize } from '../../db/connection.js';
import { logger } from '../../config/logger.js';
import { AppError, ConflictError, NotFoundError } from '../../shared/errors.js';
import { parsePagination, toPagedList } from '../../shared/pagination.js';
import { createDriverActivation, revokeAllSessions } from '../acc/auth.service.js';
import { deactivatePreviousTokens } from '../acc/credentials.js';
import { normalizeEmail } from '../acc/schemas.js';
import {
  assertNoShiftInProgress,
  cancelShiftsCascade,
  findBlockingShifts,
  shiftsConflict,
} from './shared.service.js';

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
    include: [
      { model: Vehicle, required: false, attributes: ['id', 'identifier'] },
      {
        model: Trip,
        separate: true,
        order: [['sequence', 'ASC']],
        include: [
          {
            model: Route,
            required: false,
            attributes: ['id', 'direction', 'lineId'],
            include: [{ model: Line, required: false, attributes: ['id', 'code'] }],
          },
        ],
      },
    ],
  });
  return { ...serializeDriver(driver), shifts: shifts.map(serializeDriverShift) };
}

function serializeDriverShift(shift) {
  return {
    id: shift.id,
    status: shift.status,
    scheduledStart: shift.scheduledStart,
    scheduledEnd: shift.scheduledEnd,
    actualStart: shift.actualStart,
    vehicleId: shift.vehicleId,
    vehicleIdentifier: shift.Vehicle?.identifier ?? null,
    trips: shift.Trips.map((trip) => ({
      id: trip.id,
      sequence: trip.sequence,
      status: trip.status,
      scheduledStart: trip.scheduledStart,
      actualStart: trip.actualStart,
      routeId: trip.routeId,
      direction: trip.Route?.direction ?? null,
      lineCode: trip.Route?.Line?.code ?? null,
    })),
  };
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
  // El enlace de activación va solo por correo: el token no viaja en la respuesta.
  await createDriverActivation({ user });
  logger.info(`Conductor creado por admin ${adminUser.id}: ${user.id} (${rut})`);
  return {
    ...serializeDriver(await Driver.findByPk(user.id, { include: [User] })),
    activationSent: true,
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

// Reenvío del enlace de activación (C07): el de 72 h vence o se pierde y el
// conductor aún no tiene contraseña, así que no puede ni iniciar sesión ni
// recuperarla (exige cuenta verificada). El enlace nuevo invalida el anterior y
// va solo por correo, como al crear la cuenta.
export async function resendDriverActivation(driverUserId, adminUser) {
  const driver = await Driver.findByPk(driverUserId, {
    include: [{ model: User, required: true }],
  });
  if (!driver) throw new NotFoundError('El conductor no existe');
  if (driver.User.status !== 'ACTIVE') {
    throw new AppError(409, 'USER_DISABLED', 'La cuenta está deshabilitada; habilítala primero');
  }
  if (driver.User.passwordHash) {
    throw new AppError(409, 'ALREADY_ACTIVATED', 'El conductor ya activó su cuenta');
  }
  await createDriverActivation({ user: driver.User });
  logger.info(
    `Enlace de activación reenviado al conductor ${driver.userId} por admin ${adminUser.id}`,
  );
  return { driverId: driver.userId, activationSent: true };
}

// Deshabilitar una cuenta (C26). Para conductores aplica C71: con un turno en
// curso se rechaza sin posibilidad de force; con turnos programados responde
// 409 con la lista y force=true los cancela.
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
  let hadBlocking = false;
  // El chequeo de turnos y el cambio de estado van en una sola transacción: un
  // turno que arranca entre ambos dejaría la cuenta deshabilitada en pleno turno.
  await sequelize.transaction(async (transaction) => {
    if (driver) {
      // Primero las filas de los turnos, como el orden global turno → conductor
      // → vehículo de adm/shifts.service.js; startShift espera o ya se ve en curso.
      const blocking = await findBlockingShifts(
        { driverId: driver.userId },
        { transaction, lock: transaction.LOCK.NO_KEY_UPDATE },
      );
      assertNoShiftInProgress(blocking);
      if (blocking.length > 0 && !force) {
        throw shiftsConflict(
          blocking,
          'Tiene turnos programados; revísalos o confirma con force=true para cancelarlos',
        );
      }
      if (blocking.length > 0) {
        hadBlocking = true;
        await cancelShiftsCascade(
          blocking.map((shift) => shift.id),
          { transaction },
        );
      }
    }
    await user.update({ status: 'DISABLED' }, { transaction });
    // C26: no inicia sesión y se revocan las sesiones
    await revokeAllSessions(user.id, { transaction });
  });
  logger.info(`Cuenta ${user.id} deshabilitada por admin ${adminUser.id}`);
  return { id: user.id, status: 'DISABLED', cancelledShifts: hadBlocking };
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
  await deactivatePreviousTokens(user.id, 'PASSWORD_RESET');
  logger.info(`2FA restablecida por admin ${adminUser.id} a la cuenta ${user.id} (C13)`);
  return { id: user.id, twoFactorEnabled: false };
}
