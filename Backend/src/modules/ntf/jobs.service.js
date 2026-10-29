import { Op } from 'sequelize';
import {
  Driver,
  Line,
  Notification,
  OperationSettings,
  PushToken,
  Route,
  Shift,
  Trip,
  User,
  Vehicle,
} from '../../db/models/index.js';
import {
  GPS_EPISODE_STABLE_SECONDS,
  NOTIFICATION_RETENTION_DAYS,
  PUSH_TOKEN_RETENTION_DAYS,
  SHIFT_REMINDER_MINUTES,
} from '../../config/constants.js';
import { AppError } from '../../shared/errors.js';
import { toBusinessZone } from '../../shared/time.js';
import { notifyAdmins, notifyUsers } from './service.js';

// Tareas de aviso (C82 a C86, NTF-02, NTF-03). La lógica vive aquí y recibe
// `now` para ejecutarse sin timers en las pruebas; jobs/index.js solo las
// agenda. Cada una devuelve cuántos avisos nuevos creó (o cuántos borró).

const MS_PER_MINUTE = 60000;
const MS_PER_DAY = 24 * 60 * MS_PER_MINUTE;

const clock = (value) => toBusinessZone(value).toFormat('HH:mm');

async function loadSettings() {
  const settings = await OperationSettings.findOne();
  if (!settings) {
    throw new AppError(500, 'SETTINGS_NOT_INITIALIZED', 'Ejecuta npm run seed');
  }
  return settings;
}

// C83: recordatorio de turno 30 min antes del inicio, una vez por turno. Un
// turno creado con menos anticipación recibe el recordatorio en la siguiente
// pasada; la dedup_key evita repetirlo.
export async function sendShiftReminders(now = new Date()) {
  const horizon = new Date(now.getTime() + SHIFT_REMINDER_MINUTES * MS_PER_MINUTE);
  const shifts = await Shift.findAll({
    where: { status: 'SCHEDULED', scheduledStart: { [Op.gt]: now, [Op.lte]: horizon } },
    include: [{ model: Vehicle, required: true, attributes: ['identifier'] }],
  });
  let created = 0;
  for (const shift of shifts) {
    const minutes = Math.max(1, Math.round((shift.scheduledStart - now) / MS_PER_MINUTE));
    created += await notifyUsers({
      userIds: [shift.driverId],
      type: 'SHIFT_UPCOMING',
      message: `Tu turno comienza a las ${clock(shift.scheduledStart)} (en ${minutes} min) con el vehículo ${shift.Vehicle.identifier}.`,
      payload: { shiftId: shift.id, scheduledStart: shift.scheduledStart },
      relatedType: 'shift',
      relatedId: shift.id,
      dedupKey: `SHIFT_UPCOMING:${shift.id}`,
    });
  }
  return created;
}

// C84, C85, C86: a los lost_location_seconds sin datos se avisa al conductor
// (GPS_LOST) y al administrador (LOCATION_STALE), una vez por episodio. El
// episodio se identifica por la última posición conocida; uno nuevo solo
// cuenta si la señal volvió y se mantuvo GPS_EPISODE_STABLE_SECONDS después
// del aviso anterior (aproximación: el modelo guarda una sola posición por
// viaje). La falta de ubicación se informa como un problema de actualización,
// sin asumir incumplimiento del conductor (NTF-03).
export async function detectLostLocation(now = new Date()) {
  const settings = await loadSettings();
  const trips = await Trip.findAll({
    where: { status: 'IN_PROGRESS' },
    include: [
      { model: Route, required: true, include: [{ model: Line, attributes: ['code'] }] },
      {
        model: Shift,
        required: true,
        include: [
          { model: Vehicle, required: true, attributes: ['identifier'] },
          {
            model: Driver,
            required: true,
            include: [{ model: User, required: true, attributes: ['name'] }],
          },
        ],
      },
    ],
  });
  let created = 0;
  for (const trip of trips) {
    const reference = trip.lastLocationAt ?? trip.actualStart;
    if (!reference) continue;
    const ageSeconds = Math.floor((now - reference) / 1000);
    if (ageSeconds <= settings.lostLocationSeconds) continue;

    const driverId = trip.Shift.driverId;
    const previous = await Notification.findOne({
      where: { userId: driverId, type: 'GPS_LOST', relatedType: 'trip', relatedId: trip.id },
      order: [['createdAt', 'DESC']],
    });
    if (previous) {
      const stableSince = previous.createdAt.getTime() + GPS_EPISODE_STABLE_SECONDS * 1000;
      if (!trip.lastLocationAt || trip.lastLocationAt.getTime() < stableSince) continue;
    }

    const episode = Math.floor(reference.getTime() / 1000);
    const minutes = Math.max(1, Math.round(ageSeconds / 60));
    const line = trip.Route.Line.code;
    created += await notifyUsers({
      userIds: [driverId],
      type: 'GPS_LOST',
      message: `No recibimos tu ubicación en el viaje de la línea ${line} hace ${minutes} min. Revisa el GPS y la conexión.`,
      payload: { tripId: trip.id, lastLocationAt: trip.lastLocationAt },
      relatedType: 'trip',
      relatedId: trip.id,
      dedupKey: `GPS_LOST:${trip.id}:${episode}`,
    });
    created += await notifyAdmins({
      type: 'LOCATION_STALE',
      message: `El viaje de la línea ${line} (vehículo ${trip.Shift.Vehicle.identifier}, conductor ${trip.Shift.Driver.User.name}) dejó de actualizar su ubicación hace ${minutes} min.`,
      payload: {
        tripId: trip.id,
        vehicleIdentifier: trip.Shift.Vehicle.identifier,
        driverId,
        lastLocationAt: trip.lastLocationAt,
      },
      relatedType: 'trip',
      relatedId: trip.id,
      dedupKey: `LOCATION_STALE:${trip.id}:${episode}`,
    });
  }
  return created;
}

// NTF-03: turnos que no comenzaron dentro del horario y la tolerancia
// (tolerance_minutes, C74). Se avisa mientras el turno siga dentro de su
// horario; después lo marca NO_REALIZADO la tarea de VEH (C64).
export async function detectShiftsNotStarted(now = new Date()) {
  const settings = await loadSettings();
  const limit = new Date(now.getTime() - settings.toleranceMinutes * MS_PER_MINUTE);
  const shifts = await Shift.findAll({
    where: {
      status: 'SCHEDULED',
      scheduledStart: { [Op.lt]: limit },
      scheduledEnd: { [Op.gt]: now },
    },
    include: [
      { model: Vehicle, required: true, attributes: ['identifier'] },
      {
        model: Driver,
        required: true,
        include: [{ model: User, required: true, attributes: ['name'] }],
      },
    ],
  });
  let created = 0;
  for (const shift of shifts) {
    created += await notifyAdmins({
      type: 'SHIFT_NOT_STARTED',
      message: `El turno de ${shift.Driver.User.name} (vehículo ${shift.Vehicle.identifier}) debía comenzar a las ${clock(shift.scheduledStart)} y aún no se inicia (tolerancia de ${settings.toleranceMinutes} min).`,
      payload: {
        shiftId: shift.id,
        driverId: shift.driverId,
        vehicleIdentifier: shift.Vehicle.identifier,
        scheduledStart: shift.scheduledStart,
      },
      relatedType: 'shift',
      relatedId: shift.id,
      dedupKey: `SHIFT_NOT_STARTED:${shift.id}`,
    });
  }
  return created;
}

// Tokens que no se registran desde hace PUSH_TOKEN_RETENTION_DAYS: la app que sigue
// instalada vuelve a registrar el suyo al abrirse (lastSeenAt).
export async function purgeStalePushTokens(now = new Date()) {
  const cutoff = new Date(now.getTime() - PUSH_TOKEN_RETENTION_DAYS * MS_PER_DAY);
  return PushToken.destroy({ where: { lastSeenAt: { [Op.lt]: cutoff } } });
}

// C82: los avisos se conservan 90 días.
export async function purgeOldNotifications(now = new Date()) {
  const cutoff = new Date(now.getTime() - NOTIFICATION_RETENTION_DAYS * MS_PER_DAY);
  return Notification.destroy({ where: { createdAt: { [Op.lt]: cutoff } } });
}
