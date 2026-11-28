import { PASSWORD } from '../config/constants.js';

// Regla de contraseña de C09. validatePassword devuelve los requisitos que
// faltan para que la app los muestre (C21: el indicador de fuerza es de la app;
// la API solo informa qué falta).
const REQUIREMENTS = [
  { key: 'LENGTH', ok: (pwd) => pwd.length >= PASSWORD.MIN && pwd.length <= PASSWORD.MAX },
  { key: 'LOWERCASE', ok: (pwd) => /[a-z]/.test(pwd) },
  { key: 'UPPERCASE', ok: (pwd) => /[A-Z]/.test(pwd) },
  { key: 'NUMBER', ok: (pwd) => /\d/.test(pwd) },
  { key: 'SYMBOL', ok: (pwd) => /[!-/:-@[-`{-~]/.test(pwd) },
  { key: 'NO_SPACES', ok: (pwd) => !/\s/.test(pwd) },
];

export function isValidPassword(pwd) {
  return typeof pwd === 'string' && PASSWORD.RE.test(pwd);
}

export function validatePassword(pwd) {
  if (typeof pwd !== 'string') {
    return { valid: false, missing: REQUIREMENTS.map((r) => r.key) };
  }
  const missing = REQUIREMENTS.filter((r) => !r.ok(pwd)).map((r) => r.key);
  return { valid: missing.length === 0 && isValidPassword(pwd), missing };
}
