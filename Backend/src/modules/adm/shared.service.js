import { Op } from 'sequelize';
import { Shift, Trip } from '../../db/models/index.js';
import { publishToTripRoom } from '../../realtime/index.js';
import { closeTripContext } from '../via/service.js';

// Cancela turnos y sus viajes no cerrados por una desactivación forzada
// (C66, C71). Viajes programados quedan CANCELLED con FORCED_DEACTIVATION;
// los en curso, con ADMIN (ciclo de vida), cerrando su contexto VIA con
// TRIP_CANCELLED. Corre dentro de la transacción del llamador; devuelve los
// eventos de sala para publicarlos tras el commit.
export async function cancelShiftsCascade(shiftIds, { transaction }) {
  const events = [];
  const shifts = await Shift.findAll({
    where: { id: { [Op.in]: shiftIds }, status: ['SCHEDULED', 'IN_PROGRESS'] },
    transaction,
  });
  for (const shift of shifts) {
    const trips = await Trip.findAll({
      where: { shiftId: shift.id, status: ['SCHEDULED', 'IN_PROGRESS'] },
      transaction,
    });
    for (const trip of trips) {
      const wasInProgress = trip.status === 'IN_PROGRESS';
      await trip.update(
        {
          status: 'CANCELLED',
          cancelReason: wasInProgress ? 'ADMIN' : 'FORCED_DEACTIVATION',
          actualEnd: new Date(),
        },
        { transaction },
      );
      if (wasInProgress) {
        const closed = await closeTripContext({
          tripId: trip.id,
          reason: 'TRIP_CANCELLED',
          transaction,
        });
        events.push(...closed.events);
      }
    }
    await shift.update({ status: 'CANCELLED' }, { transaction });
  }
  return events;
}

// Turnos abiertos que impiden deshabilitar (C71), con su conductor para el 409.
export async function findBlockingShifts(where) {
  return Shift.findAll({
    where: { ...where, status: ['SCHEDULED', 'IN_PROGRESS'] },
    attributes: ['id', 'driverId', 'scheduledStart', 'scheduledEnd', 'status'],
    order: [['scheduledStart', 'ASC']],
  });
}

export function publishRequestEvents(events) {
  for (const event of events) {
    publishToTripRoom(event.tripId, 'request:status', event);
  }
}
