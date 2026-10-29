import { Session, User, GuestSession } from '../db/models/index.js';
import { SESSION } from '../config/constants.js';
import { verifySessionToken } from '../shared/jwt.js';
import { UnauthorizedError, ForbiddenError } from '../shared/errors.js';

// Autenticación por JWT (convenciones del documento de decisiones):
// - usuario: el jti del token debe existir en sessions y no estar revocado
//   ni vencido (C15, C16); la cuenta debe estar activa (C26);
// - invitado: la vigencia la controla guest_sessions.expires_at, y cada
//   solicitud activa desliza la ventana de 24 h sin actividad (C06).

function bearerToken(req) {
  const header = req.headers.authorization ?? '';
  return header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : null;
}

async function authenticateGuest(payload, req) {
  const guest = await GuestSession.findByPk(payload.sub);
  const now = new Date();
  if (!guest || guest.expiresAt <= now) {
    throw new UnauthorizedError('La sesión de invitado venció; crea una nueva');
  }
  // Ventana deslizante: 24 h desde la última actividad.
  guest.lastSeenAt = now;
  guest.expiresAt = new Date(now.getTime() + SESSION.GUEST_HOURS * 60 * 60 * 1000);
  await guest.save();
  req.auth = { kind: 'guest', guestSession: guest, guestSessionId: guest.id, role: 'GUEST' };
}

async function authenticateUser(payload, req) {
  const session = await Session.findOne({ where: { jti: payload.jti } });
  const now = new Date();
  if (!session || session.revokedAt !== null || session.expiresAt <= now) {
    throw new UnauthorizedError('La sesión está cerrada o vencida; inicia sesión de nuevo');
  }
  const user = await User.findByPk(session.userId);
  if (!user || user.status !== 'ACTIVE') {
    throw new UnauthorizedError('La cuenta no está disponible');
  }
  // La sesión nació con otra versión de la contraseña (se cambió mientras ingresaba).
  if (session.passwordVersion !== user.passwordVersion) {
    throw new UnauthorizedError('La sesión está cerrada o vencida; inicia sesión de nuevo');
  }
  req.auth = { kind: 'user', user, session, role: user.role, userId: user.id };
}

export async function requireAuth(req, _res, next) {
  try {
    const token = bearerToken(req);
    if (!token) throw new UnauthorizedError('Debes iniciar sesión');
    const payload = verifySessionToken(token);
    if (!payload) throw new UnauthorizedError('La sesión no es válida o venció');
    if (payload.role === 'GUEST') {
      await authenticateGuest(payload, req);
    } else {
      await authenticateUser(payload, req);
    }
    next();
  } catch (err) {
    next(err);
  }
}

// Rutas que operan sobre la cuenta propia: un invitado no tiene cuenta.
export function requireUserAccount(req, _res, next) {
  if (!req.auth || req.auth.kind !== 'user') {
    return next(new ForbiddenError('Esta sección requiere una cuenta'));
  }
  return next();
}

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.auth || req.auth.kind !== 'user' || !roles.includes(req.auth.role)) {
      return next(new ForbiddenError());
    }
    return next();
  };
}
