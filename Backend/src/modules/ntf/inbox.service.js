import { Notification, PushToken } from '../../db/models/index.js';
import { AppError, NotFoundError } from '../../shared/errors.js';
import { parsePagination, toPagedList } from '../../shared/pagination.js';
import { PushProvider } from './push.js';
import { serializeNotification } from './service.js';

// Bandeja de avisos del usuario o invitado (NTF-01 a NTF-03) y registro de
// tokens de push (C02). Cada cliente ve y modifica solo lo suyo.

function ownerOf(auth) {
  return auth.kind === 'guest' ? { guestSessionId: auth.guestSessionId } : { userId: auth.userId };
}

export async function listNotifications(auth, query) {
  const { page, pageSize, limit, offset } = parsePagination(query);
  const where = { ...ownerOf(auth) };
  if (query.unread === 'true') where.readAt = null;
  if (query.type) where.type = query.type;
  const { rows, count } = await Notification.findAndCountAll({
    where,
    order: [
      ['createdAt', 'DESC'],
      ['id', 'DESC'],
    ],
    limit,
    offset,
  });
  return toPagedList(rows.map(serializeNotification), count, { page, pageSize });
}

async function ownedNotification(auth, id) {
  const notification = await Notification.findOne({ where: { id, ...ownerOf(auth) } });
  if (!notification) throw new NotFoundError('El aviso no existe');
  return notification;
}

// Marcar como leído no cambia nada más: ni la incidencia, ni el vehículo ni el
// turno (NTF-03, C73). Es idempotente: conserva la primera fecha de lectura.
export async function markAsRead(auth, id) {
  const notification = await ownedNotification(auth, id);
  if (notification.readAt === null) await notification.update({ readAt: new Date() });
  return serializeNotification(notification);
}

// C82: el usuario puede borrar sus avisos.
export async function deleteNotification(auth, id) {
  const notification = await ownedNotification(auth, id);
  await notification.destroy();
  return { deleted: true };
}

// Alta o actualización del token de un dispositivo. El token es único: si el
// dispositivo cambia de cuenta o de invitado, pasa al nuevo dueño.
export async function registerPushToken(auth, { token, platform }) {
  if (!PushProvider.isValidToken(token)) {
    throw new AppError(400, 'INVALID_PUSH_TOKEN', 'El token de push no es un token de Expo válido');
  }
  const owner = ownerOf(auth);
  const values = {
    userId: owner.userId ?? null,
    guestSessionId: owner.guestSessionId ?? null,
    platform,
    lastSeenAt: new Date(),
  };
  const existing = await PushToken.findOne({ where: { token } });
  if (existing) await existing.update(values);
  else await PushToken.create({ token, ...values });
  return { registered: true };
}

// La app lo llama al cerrar sesión (C16): solo borra un token propio.
export async function removePushToken(auth, token) {
  const deleted = await PushToken.destroy({ where: { token, ...ownerOf(auth) } });
  if (deleted === 0) throw new NotFoundError('El token de push no está registrado');
  return { deleted: true };
}
