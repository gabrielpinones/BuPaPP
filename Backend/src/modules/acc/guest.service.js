import { GuestSession } from '../../db/models/index.js';
import { SESSION } from '../../config/constants.js';
import { signGuestToken } from '../../shared/jwt.js';

// Sesión de invitado (C06): el backend crea la fila y firma un JWT de rol
// GUEST; la vigencia real la controla guest_sessions.expires_at y se
// desliza con la actividad (ver middlewares/auth.js).

export async function createGuestSession() {
  const now = new Date();
  const guest = await GuestSession.create({
    lastSeenAt: now,
    expiresAt: new Date(now.getTime() + SESSION.GUEST_HOURS * 60 * 60 * 1000),
  });
  const { token, expiresAt } = signGuestToken(guest);
  return { guestSessionId: guest.id, token, expiresAt };
}
