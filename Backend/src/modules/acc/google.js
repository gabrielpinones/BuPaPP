import { OAuth2Client } from 'google-auth-library';
import { env } from '../../config/env.js';
import { AppError, UnauthorizedError } from '../../shared/errors.js';

// Verificación del ID token de Google Sign-In. El client id llega por
// GOOGLE_CLIENT_ID; sin esa variable el acceso con Google se reporta como
// no disponible. Las pruebas mockean este módulo (no hay red).

export async function verifyGoogleIdToken(idToken) {
  if (!env.GOOGLE_CLIENT_ID) {
    throw new AppError(503, 'GOOGLE_NOT_CONFIGURED', 'El acceso con Google no está disponible');
  }
  try {
    const client = new OAuth2Client(env.GOOGLE_CLIENT_ID);
    const ticket = await client.verifyIdToken({ idToken, audience: env.GOOGLE_CLIENT_ID });
    const payload = ticket.getPayload();
    if (!payload?.email) {
      throw new UnauthorizedError('No se pudo verificar la cuenta de Google');
    }
    // Sin email_verified, Google no garantiza que el correo sea de quien firma el
    // token: crear la cuenta con él dejaría a cualquiera tomar el correo de otra persona.
    if (payload.email_verified !== true) {
      throw new UnauthorizedError('El correo de tu cuenta de Google no está verificado');
    }
    return {
      email: payload.email.toLowerCase(),
      name: payload.name ?? payload.email.split('@')[0],
      providerUserId: payload.sub,
    };
  } catch (err) {
    if (err instanceof UnauthorizedError) throw err;
    throw new UnauthorizedError('El token de Google no es válido o venció');
  }
}
