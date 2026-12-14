import cron from 'node-cron';
import { BUSINESS_TIMEZONE } from '../config/constants.js';
import { logger } from '../config/logger.js';
import { autoCloseTrips, markShiftsNotPerformed } from '../modules/veh/jobs.js';
import { purgeExpiredGuestSessions, purgeUnverifiedAccounts } from '../modules/acc/jobs.service.js';
import {
  detectLostLocation,
  detectShiftsNotStarted,
  purgeOldNotifications,
  purgeStalePushTokens,
  sendShiftReminders,
} from '../modules/ntf/jobs.service.js';

// Tareas programadas de la operación. La lógica vive en los servicios (así
// las pruebas la ejecutan directamente, sin timers); aquí solo se agenda:
// - C55: cerrar los viajes que llevan más de 15 min en el terminal.
// - C64: marcar NO_REALIZADO el turno que nunca se inició (1 h tras su fin).
// - C83: recordatorio de turno 30 min antes del inicio.
// - C84/C85: aviso de ubicación perdida a los 120 s sin datos.
// - NTF-03: aviso al admin del turno que no comenzó dentro de la tolerancia.
// - C82: purga diaria de avisos de más de 90 días (03:00 hora de Chile).
// - Purga diaria de las cuentas sin verificar a las 48 h (03:05).
// - Purga diaria de los tokens de push sin verse en 90 días (03:10).
// - Purga diaria de las sesiones de invitado vencidas hace más de 30 días (03:15).
// Cada minuto basta: ninguna es sensible al segundo.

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
    cron.schedule('* * * * *', () => run('sendShiftReminders', sendShiftReminders)),
    cron.schedule('* * * * *', () => run('detectLostLocation', detectLostLocation)),
    cron.schedule('* * * * *', () => run('detectShiftsNotStarted', detectShiftsNotStarted)),
    cron.schedule('0 3 * * *', () => run('purgeOldNotifications', purgeOldNotifications), {
      timezone: BUSINESS_TIMEZONE,
    }),
    cron.schedule('5 3 * * *', () => run('purgeUnverifiedAccounts', purgeUnverifiedAccounts), {
      timezone: BUSINESS_TIMEZONE,
    }),
    cron.schedule('10 3 * * *', () => run('purgeStalePushTokens', purgeStalePushTokens), {
      timezone: BUSINESS_TIMEZONE,
    }),
    cron.schedule('15 3 * * *', () => run('purgeExpiredGuestSessions', purgeExpiredGuestSessions), {
      timezone: BUSINESS_TIMEZONE,
    }),
  ];
  return () => tasks.forEach((task) => task.stop());
}

export {
  autoCloseTrips,
  detectLostLocation,
  detectShiftsNotStarted,
  markShiftsNotPerformed,
  purgeExpiredGuestSessions,
  purgeOldNotifications,
  purgeStalePushTokens,
  purgeUnverifiedAccounts,
  sendShiftReminders,
};
