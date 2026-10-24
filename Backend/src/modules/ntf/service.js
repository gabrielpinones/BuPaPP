import { Notification, User } from '../../db/models/index.js';

// Núcleo mínimo de avisos (Fase 6): inserta notificaciones con dedup_key
// (C82, C83). La entrega push (Expo), la bandeja del usuario y la retención
// llegan en la Fase 8; aquí solo se registran los avisos que los eventos
// VEH exigen (C60, C61). Un mismo evento se notifica una sola vez por
// destinatario: la clave única (destinatario, dedup_key) lo garantiza.

// Notifica a varios usuarios. Devuelve cuántas filas nuevas se crearon.
export async function notifyUsers({
  userIds,
  type,
  message,
  payload = {},
  relatedType,
  relatedId,
  dedupKey,
}) {
  let created = 0;
  for (const userId of new Set(userIds)) {
    try {
      await Notification.create({
        userId,
        type,
        message,
        payload,
        relatedType,
        relatedId,
        dedupKey,
      });
      created += 1;
    } catch (err) {
      // Clave (usuario, dedup_key) ya avisada: mismo evento, no se duplica.
      if (err.name === 'SequelizeUniqueConstraintError') continue;
      throw err;
    }
  }
  return created;
}

// Aviso a todos los administradores (NEW_INCIDENT, VEHICLE_OUT_OF_SERVICE).
export async function notifyAdmins({ type, message, payload, relatedType, relatedId, dedupKey }) {
  const admins = await User.findAll({ where: { role: 'ADMIN' }, attributes: ['id'] });
  return notifyUsers({
    userIds: admins.map((admin) => admin.id),
    type,
    message,
    payload,
    relatedType,
    relatedId,
    dedupKey,
  });
}

// Aviso a sesiones de invitado (C80: pasajeros vinculados sin cuenta).
// La dedup por (guest_session_id, dedup_key) evita repetir el mismo aviso.
export async function notifyGuests({
  guestSessionIds,
  type,
  message,
  payload = {},
  relatedType,
  relatedId,
  dedupKey,
}) {
  let created = 0;
  for (const guestSessionId of new Set(guestSessionIds)) {
    try {
      await Notification.create({
        guestSessionId,
        type,
        message,
        payload,
        relatedType,
        relatedId,
        dedupKey,
      });
      created += 1;
    } catch (err) {
      if (err.name === 'SequelizeUniqueConstraintError') continue;
      throw err;
    }
  }
  return created;
}
