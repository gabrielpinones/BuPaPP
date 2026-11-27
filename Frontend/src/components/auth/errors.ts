import { ApiError } from '@/services/api';

export type AuthContext =
  | 'login'
  | 'twoFactor'
  | 'register'
  | 'verify'
  | 'resend'
  | 'recoveryRequest'
  | 'recoveryConfirm'
  | 'google';

export type AuthErrorKind =
  | 'unverified'
  | 'sessionExpired'
  | 'wrongCode'
  | 'conflict'
  | 'tooSoon'
  | 'sms';

export interface AuthErrorInfo {
  /** Qué pasó. */
  title: string;
  /** Cómo seguir. */
  message?: string;
  kind?: AuthErrorKind;
  /** Segundos de espera del 429 de reenvío. */
  seconds?: number;
}

const GENERIC: AuthErrorInfo = {
  title: 'Ocurrió un error inesperado',
  message: 'Inténtalo de nuevo.',
};

function numberIn(text: string, unit: 's' | 'min'): number | undefined {
  const match = unit === 's' ? /(\d+)\s*s\b/.exec(text) : /(\d+)\s*min\b/.exec(text);
  return match ? Number(match[1]) : undefined;
}

/** Traduce el error de la API a texto para el Banner o el campo (ver PLAN.md, sección 9). */
export function describeError(error: unknown, context: AuthContext): AuthErrorInfo {
  if (!(error instanceof ApiError)) {
    return context === 'google'
      ? { title: 'No pudimos verificar tu cuenta de Google', message: 'Inténtalo de nuevo.' }
      : GENERIC;
  }
  const { status, code, message } = error;

  if (status === 0) {
    // Los avisos de configuración del .env son de desarrollo: se muestran tal cual.
    return message.startsWith('Falta configurar')
      ? { title: message }
      : { title: 'No hay conexión con VoyBus', message: 'Revisa tu internet e inténtalo de nuevo.' };
  }

  switch (code) {
    case 'SMS_NOT_CONFIGURED':
      return {
        title: 'Los SMS no están disponibles por ahora',
        message: 'Usa tu correo para continuar.',
        kind: 'sms',
      };
    case 'GOOGLE_NOT_CONFIGURED':
      return {
        title: 'Google no está disponible por ahora',
        message: 'Inicia sesión con tu correo o tu teléfono.',
      };
    case 'RATE_LIMITED':
      return { title: 'Hiciste muchos intentos', message: 'Espera unos minutos e inténtalo de nuevo.' };
    case 'ACCOUNT_LOCKED':
      return {
        title: 'Cuenta bloqueada por ahora',
        message: `Hubo varios intentos fallidos. Inténtalo de nuevo en ${numberIn(message, 'min') ?? 15} min o recupera tu contraseña.`,
      };
    case 'ACCOUNT_NOT_VERIFIED':
      return {
        title: 'Tu cuenta aún no está verificada',
        message: 'Ingresa el código que te enviamos para activarla.',
        kind: 'unverified',
      };
    case 'ACCOUNT_DISABLED':
      return { title: 'Tu cuenta está deshabilitada', message: 'Contacta al administrador.' };
    case 'RESEND_TOO_SOON': {
      const seconds = numberIn(message, 's') ?? 60;
      return {
        title: 'Espera un momento',
        message: `Enviamos un código hace poco. Vuelve a intentarlo en ${seconds} s.`,
        kind: 'tooSoon',
        seconds,
      };
    }
    case 'VALIDATION_ERROR':
      return {
        title: 'Revisa los datos',
        message: 'Alguno de los datos no es válido. Corrígelo e inténtalo de nuevo.',
      };
    default:
      break;
  }

  if (status >= 500) {
    return { title: 'VoyBus tuvo un problema', message: 'Inténtalo de nuevo en unos minutos.' };
  }

  if (status === 409) {
    return context === 'google'
      ? {
          title: 'Ese correo ya tiene otra forma de ingreso',
          message: 'Inicia sesión con tu correo o tu teléfono y tu contraseña.',
          kind: 'conflict',
        }
      : { title: message, kind: 'conflict' };
  }

  if (status === 401) {
    switch (context) {
      case 'login':
        return {
          title: 'No pudimos iniciar sesión',
          message:
            'El correo, el teléfono o la contraseña no son correctos. Revísalos e inténtalo de nuevo.',
        };
      case 'twoFactor':
        if (message.includes('venció') || message.includes('no está disponible')) {
          return {
            title: 'La verificación venció',
            message: 'Inicia sesión de nuevo.',
            kind: 'sessionExpired',
          };
        }
        return {
          title: 'El código no es correcto. Revísalo en tu app de autenticación e inténtalo de nuevo.',
          kind: 'wrongCode',
        };
      case 'verify':
      case 'recoveryConfirm':
        if (message.includes('venció')) {
          return { title: 'El código venció. Pide uno nuevo con «Reenviar código».', kind: 'wrongCode' };
        }
        if (message.includes('Agotaste')) {
          return {
            title: 'Agotaste los intentos. Pide un código nuevo con «Reenviar código».',
            kind: 'wrongCode',
          };
        }
        return { title: 'El código no es correcto. Revísalo o pide uno nuevo.', kind: 'wrongCode' };
      case 'google':
        return { title: 'No pudimos verificar tu cuenta de Google', message: 'Inténtalo de nuevo.' };
      default:
        break;
    }
  }

  return { title: message || GENERIC.title };
}
