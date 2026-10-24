import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { SESSION, TWOFA_PENDING_MINUTES } from '../config/constants.js';

// Emisión y verificación de JWT (convención: HS256). Tres tipos:
// - sesión de usuario: { sub, role, jti } con el jti en sessions (C15, C16);
// - invitado: { sub, role: 'GUEST' } con la vigencia en guest_sessions. La ventana
//   de 24 h sin actividad (C06) se desliza en la BD, pero el propio JWT vence a las
//   24 h de crearse: la ventana solo puede acortar la sesión, nunca alargarla;
// - intermedio de 2FA: { sub, purpose: '2fa' }, corto, sin jti en la BD.

const ISSUER = 'voybus-api';

export function signUserToken(user) {
  const jti = randomUUID();
  const expiresAt = new Date(Date.now() + SESSION.USER_DAYS * 24 * 60 * 60 * 1000);
  const token = jwt.sign({ sub: user.id, role: user.role, jti }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: `${SESSION.USER_DAYS}d`,
    issuer: ISSUER,
  });
  return { token, jti, expiresAt };
}

export function signGuestToken(guestSession) {
  const expiresAt = new Date(Date.now() + SESSION.GUEST_HOURS * 60 * 60 * 1000);
  const token = jwt.sign({ sub: guestSession.id, role: 'GUEST' }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: `${SESSION.GUEST_HOURS}h`,
    issuer: ISSUER,
  });
  return { token, expiresAt };
}

export function signTwoFactorPendingToken(user) {
  return jwt.sign({ sub: user.id, role: user.role, purpose: '2fa' }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: `${TWOFA_PENDING_MINUTES}m`,
    issuer: ISSUER,
  });
}

// Verifica firma y vigencia. Devuelve el payload o null.
export function verifyToken(token) {
  try {
    return jwt.verify(token, env.JWT_SECRET, {
      algorithms: ['HS256'],
      issuer: ISSUER,
    });
  } catch {
    return null;
  }
}

// Como verifyToken, pero solo para tokens de sesión: el de usuario (con jti) o
// el de invitado. El intermedio de 2FA es un token válido que no es una sesión
// (no tiene jti en la BD): quien lo presente como tal recibe un 401 y no un error.
export function verifySessionToken(token) {
  const payload = verifyToken(token);
  if (!payload || payload.purpose) return null;
  if (payload.role !== 'GUEST' && !payload.jti) return null;
  return payload;
}
