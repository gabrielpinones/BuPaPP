import { generateSecret, generateURI, verifySync } from 'otplib';
import { TOTP } from '../config/constants.js';
import { encryptSecret, decryptSecret } from './crypto.js';

// TOTP con otplib (C13): 6 dígitos, paso de 30 s y tolerancia de un paso
// (30 s, expresada en segundos con epochTolerance). El secreto se guarda
// cifrado en la base de datos.

export function generateTotpSecret() {
  return generateSecret();
}

export function totpKeyUri({ email, secret }) {
  return generateURI({ issuer: 'VoyBus', label: email, secret });
}

export function verifyTotp(secret, code) {
  return verifySync({
    secret,
    token: String(code),
    digits: TOTP.DIGITS,
    period: TOTP.STEP_SECONDS,
    epochTolerance: TOTP.STEP_SECONDS * TOTP.WINDOW,
  }).valid;
}

export { encryptSecret, decryptSecret };
