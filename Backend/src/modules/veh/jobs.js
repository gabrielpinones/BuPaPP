import { Op } from 'sequelize';
import { Shift, Trip } from '../../db/models/index.js';
import { sequelize } from '../../db/connection.js';
import {
  AUTO_CLOSE_TERMINAL_MINUTES,
  SHIFT_NOT_PERFORMED_MINUTES,
} from '../../config/constants.js';
import { finishInProgressTrip, publishTripEnd } from './tripEnd.js';

// Tareas programadas del conductor (C55, C64).

// Cierre automático en el terminal: viajes IN_PROGRESS cuyo último paradero
// fue superado hace más de 15 min (C55). Devuelve cuántos viajes cerró.
export async function autoCloseTrips(now = new Date()) {
  const trips = await Trip.findAll({
    where: { status: 'IN_PROGRESS', arrivedTerminalAt: { [Op.ne]: null } },
  });
  let closed = 0;
  for (const trip of trips) {
    const deadline = new Date(
      trip.arrivedTerminalAt.getTime() + AUTO_CLOSE_TERMINAL_MINUTES * 60000,
    );
    if (now <= deadline) continue;
    const closedEvents = await sequelize.transaction((transaction) =>
      finishInProgressTrip(trip.id, { endReason: 'AUTO_CLOSED', actualEnd: now }, transaction),
    );
    // Lo cerró el conductor mientras tanto: no hay nada que cerrar ni que publicar.
    if (closedEvents === null) continue;
    await publishTripEnd({ tripId: trip.id, events: closedEvents });
    closed += 1;
  }
  return closed;
}

// Turnos que nunca se iniciaron: NOT_PERFORMED 1 h después de su término
// previsto (C64); sus viajes programados quedan CANCELLED con NOT_PERFORMED.
export async function markShiftsNotPerformed(now = new Date()) {
  const deadline = new Date(now.getTime() - SHIFT_NOT_PERFORMED_MINUTES * 60000);
  const shifts = await Shift.findAll({
    where: { status: 'SCHEDULED', scheduledEnd: { [Op.lte]: deadline } },
  });
  let marked = 0;
  for (const shift of shifts) {
    await sequelize.transaction(async (transaction) => {
      // Condicional: si el conductor inició el turno mientras tanto, no se marca.
      const [updated] = await Shift.update(
        { status: 'NOT_PERFORMED' },
        { where: { id: shift.id, status: 'SCHEDULED' }, transaction },
      );
      if (updated === 0) return;
      await Trip.update(
        { status: 'CANCELLED', cancelReason: 'NOT_PERFORMED', actualEnd: now },
        { where: { shiftId: shift.id, status: 'SCHEDULED' }, transaction },
      );
      marked += 1;
    });
  }
  return marked;
}
