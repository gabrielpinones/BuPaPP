import { ApiError } from '@/services/api';

export type AccountAction =
  | 'profile'
  | 'photo'
  | 'emailRequest'
  | 'emailVerify'
  | 'password'
  | 'twoFactorEnable'
  | 'twoFactorConfirm'
  | 'twoFactorDisable';

const GENERIC = 'Algo salió mal. Inténtalo de nuevo.';

/** Mensaje de la app para un error del backend. Con 429 y con los códigos de verificación usa el del backend, que trae los plazos. */
export function accountErrorMessage(error: unknown, action: AccountAction): string {
  if (!(error instanceof ApiError)) {
    return error instanceof Error && action === 'photo'
      ? 'La imagen no se abrió. Elige otra foto e inténtalo de nuevo.'
      : GENERIC;
  }
  if (error.status === 0) {
    return 'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.';
  }

  if (error.status === 429) {
    if (error.code === 'ACCOUNT_LOCKED') return error.message;
    if (error.code === 'RESEND_TOO_SOON') return 'Espera un minuto antes de pedir otro código.';
    if (error.message.includes('demasiados códigos')) {
      return 'Ya se enviaron demasiados códigos a ese correo. Inténtalo mañana.';
    }
    return 'Demasiadas solicitudes. Espera unos minutos e inténtalo de nuevo.';
  }

  switch (action) {
    case 'profile':
      if (error.status === 409) return 'Ese alias ya está en uso. Elige otro.';
      if (error.status === 400) return 'Revisa el nombre y el alias e inténtalo de nuevo.';
      break;
    case 'photo':
      if (error.status === 400) {
        return 'No se pudo usar esa foto. Elige una imagen JPG o PNG de hasta 2 MB.';
      }
      break;
    case 'emailRequest':
      if (error.status === 401) return 'La contraseña no es correcta. Revísala e inténtalo de nuevo.';
      if (error.status === 409) return 'Ya existe una cuenta con ese correo. Usa otro.';
      if (error.status === 400) return 'Ingresa un correo válido y distinto del actual.';
      break;
    case 'emailVerify':
      if (error.status === 401) return error.message;
      break;
    case 'password':
      if (error.status === 401) {
        return 'La contraseña actual no es correcta. Revísala e inténtalo de nuevo.';
      }
      if (error.status === 400) {
        return 'Revisa que la contraseña nueva cumpla los requisitos y que ambas coincidan.';
      }
      break;
    case 'twoFactorEnable':
      if (error.status === 401 && error.message.includes('Google')) {
        return 'Por ahora no puedes activar la verificación en dos pasos si entras con Google.';
      }
      if (error.status === 401) return 'La contraseña no es correcta. Revísala e inténtalo de nuevo.';
      if (error.status === 409) return 'La verificación en dos pasos ya estaba activada.';
      break;
    case 'twoFactorConfirm':
      if (error.status === 401) {
        return 'El código no es correcto. Revisa que la hora de tu teléfono sea automática e inténtalo otra vez.';
      }
      if (error.status === 409) {
        return error.message.includes('ya está activada')
          ? 'La verificación en dos pasos ya estaba activada.'
          : 'La configuración se perdió. Empieza de nuevo.';
      }
      break;
    case 'twoFactorDisable':
      if (error.status === 401) {
        return 'El código no es correcto. Revisa el código actual de tu app e inténtalo otra vez.';
      }
      if (error.status === 409) return 'La verificación en dos pasos ya estaba desactivada.';
      break;
  }
  return GENERIC;
}
