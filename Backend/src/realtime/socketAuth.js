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
      socket.auth = { kind: 'guest', guestSessionId: guest.id, role: 'GUEST' };
      return next();
    }

    const session = await Session.findOne({ where: { jti: payload.jti } });
    if (!session || session.revokedAt !== null || session.expiresAt <= now) {
      return next(new Error('unauthorized'));
    }
    const user = await User.findByPk(session.userId);
    if (!user || user.status !== 'ACTIVE') return next(new Error('unauthorized'));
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
