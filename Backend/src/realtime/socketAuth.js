import { Session, User, GuestSession } from '../db/models/index.js';
import { verifySessionToken } from '../shared/jwt.js';

// Autenticación de Socket.IO: el cliente envía el mismo JWT por
// handshake.auth.token. Deja socket.auth = { kind, role, ... } para que las
// fases de tiempo real autoricen las salas (line:{id}, trip:{id}, admin).
export async function socketAuth(socket, next) {
  try {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('unauthorized'));
    const payload = verifySessionToken(token);
    if (!payload) return next(new Error('unauthorized'));

    const now = new Date();
    if (payload.role === 'GUEST') {
      const guest = await GuestSession.findByPk(payload.sub);
      if (!guest || guest.expiresAt <= now) return next(new Error('unauthorized'));
      // La ventana de la BD se desliza con la actividad REST; el JWT vence a las 24 h
      // de crearse. El socket vive hasta el que llegue primero (realtime/index.js).
      socket.auth = {
        kind: 'guest',
        guestSessionId: guest.id,
        role: 'GUEST',
        jwtExpiresAt: payload.exp * 1000,
        expiresAt: Math.min(guest.expiresAt.getTime(), payload.exp * 1000),
      };
      return next();
    }

    const session = await Session.findOne({ where: { jti: payload.jti } });
    if (!session || session.revokedAt !== null || session.expiresAt <= now) {
      return next(new Error('unauthorized'));
    }
    const user = await User.findByPk(session.userId);
    if (!user || user.status !== 'ACTIVE') return next(new Error('unauthorized'));
    if (session.passwordVersion !== user.passwordVersion) return next(new Error('unauthorized'));
    // jti y vencimiento: la conexión se cierra al revocar o vencer esa sesión
    // (realtime/index.js); socketAuth solo valida el token al conectar.
    socket.auth = {
      kind: 'user',
      userId: user.id,
      role: user.role,
      jti: session.jti,
      expiresAt: session.expiresAt.getTime(),
    };
    return next();
  } catch {
    return next(new Error('unauthorized'));
  }
}

// ¿Sigue vigente la sesión de un socket de usuario? La autenticación se hace
// antes de que el socket entre a las salas de su sesión; una revocación que se
// confirma entre ambos pasos no lo alcanzaría. Se vuelve a comprobar después de
// unirse: o ve la revocación, o ocurre antes de que se cierren los sockets de la
// sesión y ese cierre ya lo alcanza. Los invitados no tienen revocación.
export async function isStillAuthorized(auth) {
  if (auth.kind !== 'user') return true;
  const session = await Session.findOne({
    where: { jti: auth.jti },
    attributes: ['userId', 'revokedAt', 'expiresAt', 'passwordVersion'],
  });
  if (!session || session.revokedAt !== null || session.expiresAt <= new Date()) return false;
  const user = await User.findByPk(session.userId, { attributes: ['status', 'passwordVersion'] });
  return user?.status === 'ACTIVE' && user.passwordVersion === session.passwordVersion;
}
