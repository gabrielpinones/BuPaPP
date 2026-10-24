import { Op } from 'sequelize';
import { Shift, Trip } from '../../db/models/index.js';
import { publishToTripRoom } from '../../realtime/index.js';
import { AppError } from '../../shared/errors.js';

const affectedShift = (shift) => ({
  shiftId: shift.id,
  driverId: shift.driverId,
  status: shift.status,
  scheduledStart: shift.scheduledStart,
  scheduledEnd: shift.scheduledEnd,
});

// Turnos abiertos que afectan deshabilitar a un conductor o un vehículo (C71).
export async function findBlockingShifts(where) {
  return Shift.findAll({
    where: { ...where, status: ['SCHEDULED', 'IN_PROGRESS'] },
    attributes: ['id', 'driverId', 'scheduledStart', 'scheduledEnd', 'status'],
    order: [['scheduledStart', 'ASC']],
  });
}

// C71: no se deshabilita a un conductor ni a un vehículo con un viaje en curso,
// y un turno EN CURSO no se cancela (C75). Este bloqueo no se confirma con
// force=true: hay que esperar el término del turno.
export function assertNoShiftInProgress(shifts) {
  const active = shifts.filter((shift) => shift.status === 'IN_PROGRESS');
  if (active.length > 0) {
    throw new AppError(
      409,
      'ACTIVE_SHIFT',
      'Tiene un turno en curso; no se puede deshabilitar hasta que termine (C71)',
      { affected: active.map(affectedShift) },
    );
  }
}

// 409 confirmable con force=true: solo quedan turnos programados (C66, C71).
export function shiftsConflict(shifts, message) {
  return new AppError(409, 'SHIFTS_IN_PROGRESS', message, {
    affected: shifts.map(affectedShift),
  });
}

// Cancela turnos programados y sus viajes por una desactivación forzada (C66,
// C71): los viajes quedan CANCELLED con FORCED_DEACTIVATION. Los turnos en
// curso nunca llegan aquí (assertNoShiftInProgress). Corre dentro de la
// transacción del llamador.
export async function cancelShiftsCascade(shiftIds, { transaction }) {
  const shifts = await Shift.findAll({
    where: { id: { [Op.in]: shiftIds }, status: 'SCHEDULED' },
    transaction,
  });
  for (const shift of shifts) {
    await Trip.update(
      { status: 'CANCELLED', cancelReason: 'FORCED_DEACTIVATION', actualEnd: new Date() },
      { where: { shiftId: shift.id, status: 'SCHEDULED' }, transaction },
    );
    await shift.update({ status: 'CANCELLED' }, { transaction });
  }
  return shifts;
}

export function publishRequestEvents(events) {
  for (const event of events) {
    publishToTripRoom(event.tripId, 'request:status', event);
  }
}
