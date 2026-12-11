import { randomInt } from 'node:crypto';
import { Op } from 'sequelize';
import { User, Vehicle, VehicleStatusChange } from '../../db/models/index.js';
import { sequelize } from '../../db/connection.js';
import { logger } from '../../config/logger.js';
import { AppError, ConflictError, NotFoundError } from '../../shared/errors.js';
import { parsePagination, toPagedList } from '../../shared/pagination.js';
import { normalizePlate } from '../../shared/plate.js';
import { notifyUsers } from '../ntf/service.js';
import { notifyVehicleStatusChange } from '../ntf/events.js';
import {
  assertNoShiftInProgress,
  cancelShiftsCascade,
  findBlockingShifts,
  shiftsConflict,
} from './shared.service.js';

// Vehículos (ADM-02; C45, C59, C70, C71). Solo el admin pone «en
// mantenimiento» y devuelve a operativo desde mantenimiento o fuera de
// servicio (C59). Un vehículo deshabilitado no se asigna (C70/C71).

function newLinkCode() {
  // C45: código aleatorio del QR, distinto de la patente.
  return `VB-${String(randomInt(0, 1000000)).padStart(6, '0')}`;
}

export function serializeVehicle(vehicle) {
  return {
    id: vehicle.id,
    identifier: vehicle.identifier,
    licensePlate: vehicle.licensePlate,
    capacity: vehicle.capacity,
    linkCode: vehicle.linkCode,
    status: vehicle.status,
    isEnabled: vehicle.isEnabled,
  };
}

export async function listVehicles(query) {
  const { page, pageSize, limit, offset } = parsePagination(query);
  const where = {};
  if (query.status) where.status = query.status;
  if (query.isEnabled !== undefined) where.isEnabled = query.isEnabled === 'true';
  const { rows, count } = await Vehicle.findAndCountAll({
    where,
    order: [['identifier', 'ASC']],
    limit,
    offset,
  });
  return toPagedList(rows.map(serializeVehicle), count, { page, pageSize });
}

export async function createVehicle({ identifier, licensePlate, capacity }) {
  const plate = normalizePlate(licensePlate);
  const [idTaken, plateTaken] = await Promise.all([
    Vehicle.findOne({ where: { identifier } }),
    Vehicle.findOne({ where: { licensePlate: plate } }),
  ]);
  if (idTaken) throw new ConflictError('Ya existe un vehículo con ese número interno');
  if (plateTaken) throw new ConflictError('Ya existe un vehículo con esa patente');
  const vehicle = await Vehicle.create({
    identifier,
    licensePlate: plate,
    capacity,
    linkCode: newLinkCode(),
  });
  return serializeVehicle(vehicle);
}

async function loadVehicle(vehicleId) {
  const vehicle = await Vehicle.findByPk(vehicleId);
  if (!vehicle) throw new NotFoundError('El vehículo no existe');
  return vehicle;
}

export async function updateVehicle(vehicleId, body, { force }, adminUser) {
  const vehicle = await loadVehicle(vehicleId);
  const next = { ...body };
  if (next.licensePlate) next.licensePlate = normalizePlate(next.licensePlate);
  if (next.identifier && next.identifier !== vehicle.identifier) {
    const taken = await Vehicle.findOne({ where: { identifier: next.identifier } });
    if (taken) throw new ConflictError('Ya existe un vehículo con ese número interno');
  }
  if (next.licensePlate && next.licensePlate !== vehicle.licensePlate) {
    const taken = await Vehicle.findOne({ where: { licensePlate: next.licensePlate } });
    if (taken) throw new ConflictError('Ya existe un vehículo con esa patente');
  }
  // C70/C71: con un turno en curso se rechaza sin force; con turnos
  // programados exige force=true, que los cancela y avisa a sus conductores.
  if (next.isEnabled === false && vehicle.isEnabled) {
    const { identifier } = vehicle; // el aviso nombra el vehículo como lo conocía el conductor
    // Chequeo y deshabilitación en una sola transacción, bloqueando primero los
    // turnos (orden turno → conductor → vehículo de adm/shifts.service.js): un
    // turno que arranca a la vez espera o ya se ve en curso.
    const blocking = await sequelize.transaction(async (transaction) => {
      const found = await findBlockingShifts(
        { vehicleId: vehicle.id },
        { transaction, lock: transaction.LOCK.NO_KEY_UPDATE },
      );
      assertNoShiftInProgress(found);
      if (found.length > 0 && !force) {
        throw shiftsConflict(
          found,
          'El vehículo tiene turnos programados; confirma con force=true para cancelarlos',
        );
      }
      if (found.length > 0) {
        await cancelShiftsCascade(
          found.map((shift) => shift.id),
          { transaction },
        );
      }
      await vehicle.update(next, { transaction });
      return found;
    });
    for (const shift of blocking) {
      await notifyUsers({
        userIds: [shift.driverId],
        type: 'ASSIGNMENT_CHANGED',
        message: `Tu turno del ${shift.scheduledStart.toISOString()} fue cancelado: el vehículo ${identifier} fue deshabilitado (C71)`,
        payload: { shiftId: shift.id, vehicleId: vehicle.id },
        relatedType: 'shift',
        relatedId: shift.id,
        dedupKey: `ASSIGNMENT_CHANGED:shift:${shift.id}:vehicle-disabled`,
      });
    }
  } else {
    await vehicle.update(next);
  }
  logger.info(`Vehículo ${vehicle.id} actualizado por admin ${adminUser.id}`);
  return serializeVehicle(vehicle);
}

export async function regenerateLinkCode(vehicleId, adminUser) {
  const vehicle = await loadVehicle(vehicleId);
  // Reintenta ante una colisión improbable del código aleatorio.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const linkCode = newLinkCode();
    const taken = await Vehicle.findOne({ where: { linkCode, id: { [Op.ne]: vehicle.id } } });
    if (!taken) {
      await vehicle.update({ linkCode });
      logger.info(
        `link_code regenerado del vehículo ${vehicle.id} por admin ${adminUser.id} (C45)`,
      );
      return serializeVehicle(vehicle);
    }
  }
  throw new AppError(500, 'LINK_CODE_GENERATION_FAILED', 'No se pudo generar un código único');
}

// Cambio de estado administrativo (C59). El admin puede poner el vehículo en
// mantenimiento y devolverlo a operativo desde mantenimiento o fuera de
// servicio; de operativo a mantenimiento directo también es válido («pone en
// mantenimiento»), pero no desde otro estado distinto de los dos permitidos
// para «devolver a operativo».
export async function setVehicleStatus(vehicleId, { status, reason }, adminUser) {
  const vehicle = await loadVehicle(vehicleId);
  if (status === vehicle.status) throw new ConflictError('El vehículo ya está en ese estado');
  if (status === 'OPERATIONAL' && !['MAINTENANCE', 'OUT_OF_SERVICE'].includes(vehicle.status)) {
    throw new ConflictError(
      'Solo se devuelve a operativo desde mantenimiento o fuera de servicio (C59)',
    );
  }
  const fromStatus = vehicle.status;
  let change;
  await sequelize.transaction(async (transaction) => {
    await vehicle.update({ status }, { transaction });
    change = await VehicleStatusChange.create(
      {
        vehicleId: vehicle.id,
        changedBy: adminUser.id,
        shiftId: null,
        fromStatus,
        toStatus: status,
        reason: reason ?? null,
        changedAt: new Date(),
      },
      { transaction },
    );
  });
  logger.info(`Vehículo ${vehicle.id} a ${status} por admin ${adminUser.id} (C59)`);
  // NTF-02: los conductores con turno en este vehículo saben que cambió su estado.
  await notifyVehicleStatusChange({ vehicle, change });
  return serializeVehicle(vehicle);
}

// Historial de estados del vehículo (ADM-02): cada cambio conserva su fecha,
// responsable (conductor o admin) y motivo. Sirve también para consultar las
// observaciones que registran los conductores (C58).
export async function listStatusChanges(vehicleId, query) {
  await loadVehicle(vehicleId);
  const { page, pageSize, limit, offset } = parsePagination(query);
  const { rows, count } = await VehicleStatusChange.findAndCountAll({
    where: { vehicleId },
    include: [{ model: User, required: true, attributes: ['id', 'name', 'role'] }],
    order: [
      ['changedAt', 'DESC'],
      ['id', 'DESC'],
    ],
    limit,
    offset,
  });
  const items = rows.map((change) => ({
    id: change.id,
    fromStatus: change.fromStatus,
    toStatus: change.toStatus,
    reason: change.reason,
    changedAt: change.changedAt,
    shiftId: change.shiftId,
    changedBy: { id: change.User.id, name: change.User.name, role: change.User.role },
  }));
  return toPagedList(items, count, { page, pageSize });
}
