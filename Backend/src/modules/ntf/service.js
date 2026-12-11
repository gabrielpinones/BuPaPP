import { Notification, PushToken, Preference, User } from '../../db/models/index.js';
import { logger } from '../../config/logger.js';
import { MAX_PUSH_TOKENS_PER_OWNER } from '../../config/constants.js';
import { publishToGuest, publishToUser } from '../../realtime/index.js';
import { getPushProvider } from './push.js';
import { allowsPush, LOCKED_TYPES } from './preferences.js';

// Avisos (NTF-01 a NTF-03, C02, C80 a C86). Una sola puerta de entrada: cada
// aviso se inserta con su dedup_key (la clave única destinatario + dedup_key
// garantiza un aviso por evento, C82), se publica por Socket.IO a la sala
// personal del destinatario y se entrega como push si hay token y la
// preferencia lo permite. La entrega nunca rompe la operación de negocio.

const PUSH_TITLE = 'VoyBus';

export function serializeNotification(notification) {
  return {
    id: notification.id,
    type: notification.type,
    message: notification.message,
    payload: notification.payload,
    relatedType: notification.relatedType,
    relatedId: notification.relatedId,
    createdAt: notification.createdAt,
    readAt: notification.readAt ?? null,
  };
}

// ---------- entrega ----------

// Un aviso creado solo con guestSessionId deja userId en `undefined` (no en
// null) hasta recargarlo: el dueño se decide por la presencia del valor.
const isUserNotice = (notification) =>
  notification.userId !== null && notification.userId !== undefined;

// Entregas en curso: el push se envía sin bloquear la respuesta HTTP; las
// pruebas esperan su término con flushDeliveries().
const pending = new Set();

export async function flushDeliveries() {
  while (pending.size > 0) await Promise.allSettled([...pending]);
}

function schedule(task) {
  const promise = task()
    .catch((err) => logger.error('No se pudo entregar el aviso', { stack: err.stack }))
    .finally(() => pending.delete(promise));
  pending.add(promise);
}

// ¿Este destinatario acepta el push? Los usuarios con preferencias por tipo
// (C29); el invitado no las tiene en el servidor (C30).
async function pushAllowed(notification) {
  if (!isUserNotice(notification)) return true;
  if (LOCKED_TYPES.includes(notification.type)) return true;
  const preference = await Preference.findOne({ where: { userId: notification.userId } });
  return allowsPush(notification.type, preference?.notificationsByType ?? {});
}

async function deliverPush(notification) {
  const owner = isUserNotice(notification)
    ? { userId: notification.userId }
    : { guestSessionId: notification.guestSessionId };
  const tokens = await PushToken.findAll({
    where: owner,
    order: [
      ['lastSeenAt', 'DESC'],
      ['id', 'DESC'],
    ],
    limit: MAX_PUSH_TOKENS_PER_OWNER,
  });
  if (tokens.length === 0) return;
  // Una cuenta deshabilitada no recibe push aunque conserve algún token.
  if (isUserNotice(notification)) {
    const user = await User.findByPk(notification.userId, { attributes: ['status'] });
    if (user?.status !== 'ACTIVE') return;
  }
  if (!(await pushAllowed(notification))) return;

  // C57: las alertas que no se desactivan salen con prioridad alta.
  const priority = LOCKED_TYPES.includes(notification.type) ? 'high' : 'default';
  const messages = tokens.map((record) => ({
    to: record.token,
    title: PUSH_TITLE,
    body: notification.message,
    sound: 'default',
    priority,
    data: {
      notificationId: notification.id,
      type: notification.type,
      relatedType: notification.relatedType,
      relatedId: notification.relatedId,
    },
  }));
  const tickets = await getPushProvider().send(messages);
  // Un token que Expo ya no reconoce se borra (la app se desinstaló o lo rotó).
  const stale = tokens.filter((_, index) => tickets[index]?.error === 'DeviceNotRegistered');
  if (stale.length > 0) {
    await PushToken.destroy({ where: { id: stale.map((record) => record.id) } });
  }
}

function afterCreate(notification) {
  const payload = serializeNotification(notification);
  if (isUserNotice(notification)) publishToUser(notification.userId, 'notification:new', payload);
  else publishToGuest(notification.guestSessionId, 'notification:new', payload);
  schedule(() => deliverPush(notification));
}

// Inserta un aviso para un dueño. Devuelve true si es nuevo; false si ese
// destinatario ya tenía el mismo evento (misma dedup_key).
async function createNotice(owner, fields) {
  try {
    const notification = await Notification.create({ ...owner, ...fields });
    afterCreate(notification);
    return true;
  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') return false;
    throw err;
  }
}

function fieldsOf({ type, message, payload = {}, relatedType, relatedId, dedupKey }) {
  return { type, message, payload, relatedType, relatedId, dedupKey };
}

// ---------- API para los módulos ----------

// Notifica a varios usuarios. Devuelve cuántas filas nuevas se crearon.
export async function notifyUsers({ userIds, ...notice }) {
  let created = 0;
  for (const userId of new Set(userIds)) {
    if (await createNotice({ userId }, fieldsOf(notice))) created += 1;
  }
  return created;
}

// Aviso a todos los administradores (NEW_INCIDENT, VEHICLE_OUT_OF_SERVICE...).
export async function notifyAdmins(notice) {
  const admins = await User.findAll({
    where: { role: 'ADMIN', status: 'ACTIVE' },
    attributes: ['id'],
  });
  return notifyUsers({ userIds: admins.map((admin) => admin.id), ...notice });
}

// Aviso a sesiones de invitado (C80: pasajeros vinculados sin cuenta).
export async function notifyGuests({ guestSessionIds, ...notice }) {
  let created = 0;
  for (const guestSessionId of new Set(guestSessionIds)) {
    if (await createNotice({ guestSessionId }, fieldsOf(notice))) created += 1;
  }
  return created;
}
