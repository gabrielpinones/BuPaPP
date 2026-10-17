import cron from 'node-cron';
import { logger } from '../config/logger.js';
import { autoCloseTrips, markShiftsNotPerformed } from '../modules/veh/service.js';

// Tareas programadas de la operación. La lógica vive en los servicios (así
// las pruebas la ejecutan directamente, sin timers); aquí solo se agenda:
// - C55: cerrar los viajes que llevan más de 15 min en el terminal.
// - C64: marcar NO_REALIZADO el turno que nunca se inició (1 h tras su fin).
// Cada minuto basta: ninguna de las dos es sensible al segundo.

async function run(name, fn) {
  try {
    const affected = await fn();
    if (affected > 0) logger.info(`Tarea ${name}: ${affected} registro(s) afectados`);
  } catch (err) {
    logger.error(`Tarea ${name} falló`, { stack: err.stack });
  }
}

// Arranca los cron y devuelve una función de detención (apagado ordenado).
export function startJobs() {
  const tasks = [
    cron.schedule('* * * * *', () => run('autoCloseTrips', autoCloseTrips)),
    cron.schedule('* * * * *', () => run('markShiftsNotPerformed', markShiftsNotPerformed)),
  ];
  return () => tasks.forEach((task) => task.stop());
}

export { autoCloseTrips, markShiftsNotPerformed };
