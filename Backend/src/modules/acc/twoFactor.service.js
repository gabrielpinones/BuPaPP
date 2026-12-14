import bcrypt from 'bcrypt';
import { ConflictError, UnauthorizedError } from '../../shared/errors.js';
import {
  decryptSecret,
  encryptSecret,
  generateTotpSecret,
  totpKeyUri,
  verifyTotp,
} from '../../shared/totp.js';
import { verifyCredential } from './credentials.js';

// ---------- verificación en dos pasos (C13) ----------

// El código de un TOTP cuenta en el mismo contador y bloqueo que la contraseña del
// ingreso (C13, C14): sin eso, quien tiene una sesión prestada probaba códigos sin fin
// en confirmar o desactivar el factor.
export async function assertTotpCode(user, code, message) {
  await verifyCredential(
    user,
    () => user.twoFactorSecret && verifyTotp(decryptSecret(user.twoFactorSecret), code),
    message,
  );
}

// Activar el factor exige autenticarse de nuevo: la contraseña (con el conteo de
// intentos del ingreso) o, en una cuenta de Google que no tiene contraseña, un ID token
// reciente de la misma cuenta. Con una sesión sola, quien la tuviera prestada podría
// dejar al dueño fuera de su cuenta.
async function assertFreshCredentials(user, { password, idToken, verifyGoogleIdToken }) {
  if (user.passwordHash) {
    if (!password) throw new UnauthorizedError('Confirma tu contraseña para continuar');
    await verifyCredential(
      user,
      () => bcrypt.compare(password, user.passwordHash),
      'La contraseña no es correcta',
    );
    return;
  }
  if (!idToken) throw new UnauthorizedError('Confirma tu cuenta de Google para continuar');
  const profile = await verifyGoogleIdToken(idToken);
  if (profile.providerUserId !== user.providerUserId) {
    throw new UnauthorizedError('Esta cuenta de Google no es la de tu sesión');
  }
}

export async function enableTwoFactor(user, credentials) {
  if (user.twoFactorEnabled)
    throw new ConflictError('La verificación en dos pasos ya está activada');
  await assertFreshCredentials(user, credentials);
  const secret = generateTotpSecret();
  user.twoFactorSecret = encryptSecret(secret);
  await user.save();
  return { secret, keyUri: totpKeyUri({ email: user.email ?? user.phone, secret }) };
}

export async function confirmTwoFactor(user, { code }) {
  if (user.twoFactorEnabled)
    throw new ConflictError('La verificación en dos pasos ya está activada');
  if (!user.twoFactorSecret) {
    throw new ConflictError('Primero solicita habilitar la verificación en dos pasos');
  }
  await assertTotpCode(user, code, 'El código del autenticador no es válido');
  user.twoFactorEnabled = true;
  await user.save();
  return { enabled: true };
}

export async function disableTwoFactor(user, { code }) {
  if (!user.twoFactorEnabled) {
    throw new ConflictError('La verificación en dos pasos no está activada');
  }
  await assertTotpCode(user, code, 'El código del autenticador no es válido');
  user.twoFactorEnabled = false;
  user.twoFactorSecret = null;
  await user.save();
  return { disabled: true };
}
