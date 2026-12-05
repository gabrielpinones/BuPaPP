import { useState } from 'react';

import { normalizeIdentifier } from '@/services/authService';

// Reglas del backend (Backend/src/modules/acc/schemas.js y config/constants.js).
const EMAIL_RE = /^\S+@\S+\.\S+$/;
const PHONE_RE = /^\+[1-9]\d{7,14}$/;
const NAME_RE = /^[\p{L}][\p{L} '-]*$/u;
const SYMBOL_RE = /[!-/:-@[-`{-~]/;
const CODE_RE = /^\d{6}$/;

// Backend/src/shared/password.js: 8 a 15 caracteres ASCII imprimibles (0x21-0x7E) con minúscula,
// mayúscula, número y símbolo. noSpaces y noAccents juntos equivalen al rango 0x21-0x7E.
export const PASSWORD_CHECKS = {
  length: (pwd: string) => pwd.length >= 8 && pwd.length <= 15,
  lowercase: (pwd: string) => /[a-z]/.test(pwd),
  uppercase: (pwd: string) => /[A-Z]/.test(pwd),
  number: (pwd: string) => /\d/.test(pwd),
  symbol: (pwd: string) => SYMBOL_RE.test(pwd),
  noSpaces: (pwd: string) => !/\s/.test(pwd),
  noAccents: (pwd: string) => /^[!-~\s]*$/.test(pwd),
};

export const PASSWORD_HELP =
  'De 8 a 15 caracteres, con mayúscula, minúscula, número y símbolo, sin espacios.';
export const PASSWORD_RULES =
  'minlength: 8; maxlength: 15; required: lower; required: upper; required: digit; required: [!-/:-@[-`{-~];';
export const PHONE_HELP = 'Número chileno de 9 dígitos, por ejemplo 9 1234 5678.';

/** Regla del nombre (2 a 50 letras); cada pantalla elige su mensaje. */
export function nameIssue(value: string): 'short' | 'long' | 'chars' | null {
  const name = value.trim();
  if (name.length < 2) return 'short';
  if (name.length > 50) return 'long';
  return NAME_RE.test(name) ? null : 'chars';
}

export function nameProblem(value: string): string | null {
  const issue = nameIssue(value);
  if (issue === 'short') return 'Escribe tu nombre (mínimo 2 letras).';
  return issue ? 'Usa solo letras, espacios, apóstrofos y guiones.' : null;
}

export function isEmail(value: string): boolean {
  return EMAIL_RE.test(value);
}

export function emailProblem(value: string): string | null {
  const email = value.trim();
  return email.length <= 254 && isEmail(email)
    ? null
    : 'Escribe un correo válido, por ejemplo nombre@correo.cl.';
}

export function phoneProblem(value: string): string | null {
  return PHONE_RE.test(normalizeIdentifier(value))
    ? null
    : 'Escribe un teléfono válido, por ejemplo 9 1234 5678.';
}

/** Campo único del login: correo o teléfono. */
export function identifierProblem(value: string): string | null {
  const text = value.trim();
  if (!text) return 'Ingresa tu correo o tu teléfono.';
  const valid = text.includes('@') ? isEmail(text) : PHONE_RE.test(normalizeIdentifier(text));
  return valid ? null : 'Escribe un correo válido o un teléfono de 9 dígitos, por ejemplo 9 1234 5678.';
}

export function passwordProblem(value: string): string | null {
  if (!value) return 'Escribe una contraseña.';
  if (!PASSWORD_CHECKS.noSpaces(value) || !PASSWORD_CHECKS.noAccents(value)) {
    return 'La contraseña no puede tener espacios, tildes ni ñ.';
  }
  const missing: string[] = [];
  if (!PASSWORD_CHECKS.length(value)) missing.push('entre 8 y 15 caracteres');
  if (!PASSWORD_CHECKS.uppercase(value)) missing.push('una mayúscula');
  if (!PASSWORD_CHECKS.lowercase(value)) missing.push('una minúscula');
  if (!PASSWORD_CHECKS.number(value)) missing.push('un número');
  if (!PASSWORD_CHECKS.symbol(value)) missing.push('un símbolo (por ejemplo # o !)');
  if (missing.length === 0) return null;
  const list =
    missing.length > 1
      ? `${missing.slice(0, -1).join(', ')} y ${missing[missing.length - 1]}`
      : missing[0];
  return `La contraseña necesita ${list}.`;
}

export function confirmProblem(password: string, confirm: string): string | null {
  return password === confirm ? null : 'Las contraseñas no coinciden.';
}

export function isCode(value: string): boolean {
  return CODE_RE.test(value);
}

export function codeProblem(value: string): string | null {
  return isCode(value) ? null : 'El código tiene 6 dígitos.';
}

/** +56912345678 se muestra como +56 9 1234 5678; otros números se dejan como están. */
export function formatPhone(e164: string): string {
  const match = /^\+569(\d{4})(\d{4})$/.exec(e164);
  return match ? `+56 9 ${match[1]} ${match[2]}` : e164;
}

type Touch = { dirty: boolean; blurred: boolean };

/**
 * Cuándo mostrar el error de un campo: después de que la persona lo cambió y salió de él, o después
 * de intentar enviar. Desde ahí se valida en vivo y el error desaparece apenas se corrige.
 */
export function useFieldState<K extends string>() {
  const [touched, setTouched] = useState<Partial<Record<K, Touch>>>({});
  const [attempted, setAttempted] = useState(false);

  return {
    attempted,
    attempt: () => setAttempted(true),
    changed: (field: K) =>
      setTouched((prev) => ({
        ...prev,
        [field]: { dirty: true, blurred: prev[field]?.blurred ?? false },
      })),
    left: (field: K) =>
      setTouched((prev) => ({
        ...prev,
        [field]: { dirty: prev[field]?.dirty ?? false, blurred: true },
      })),
    show: (field: K) =>
      attempted || (touched[field]?.dirty === true && touched[field]?.blurred === true),
    reset: () => {
      setTouched({});
      setAttempted(false);
    },
  };
}
