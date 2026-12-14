export interface DeleteAccountUser {
  authProvider?: string;
  twoFactorEnabled?: boolean;
}

export interface DeleteAccountInput {
  password: string;
  idToken: string;
  code: string;
}

export type DeleteAccountField = 'password' | 'idToken' | 'code';

export type DeleteAccountBodyResult =
  | { ok: true; body: { password?: string; idToken?: string; code?: string } }
  | { ok: false; errors: Partial<Record<DeleteAccountField, string>> };

/** Arma el cuerpo de DELETE /me según el proveedor de la cuenta y si tiene verificación en dos pasos. */
export function buildDeleteAccountBody(
  user: DeleteAccountUser,
  input: DeleteAccountInput,
): DeleteAccountBodyResult {
  const errors: Partial<Record<DeleteAccountField, string>> = {};
  const body: { password?: string; idToken?: string; code?: string } = {};

  if (user.authProvider === 'GOOGLE') {
    if (input.idToken !== '') body.idToken = input.idToken;
    else errors.idToken = 'Confirma con Google para continuar.';
  } else if (input.password === '') {
    errors.password = 'Ingresa tu contraseña.';
  } else {
    body.password = input.password;
  }

  if (user.twoFactorEnabled === true) {
    const code = input.code.trim();
    if (/^\d{6}$/.test(code)) body.code = code;
    else errors.code = 'Escribe el código de 6 dígitos de tu app.';
  }

  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, body };
}

export interface DeleteAccountFailure {
  status: number;
  code?: string;
  message?: string;
}

export interface DeleteAccountErrorView {
  /** Campo junto al que se muestra; `form` va en un aviso sobre el botón. */
  field: DeleteAccountField | 'form';
  message: string;
}

/** Traduce el error HTTP de DELETE /me al mensaje de la app y al campo que lo muestra. */
export function deleteAccountError(
  failure: DeleteAccountFailure,
  user: DeleteAccountUser,
): DeleteAccountErrorView {
  const google = user.authProvider === 'GOOGLE';
  switch (failure.status) {
    case 0:
      return {
        field: 'form',
        message: 'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.',
      };
    case 400:
      return { field: 'form', message: 'Revisa los datos e inténtalo de nuevo.' };
    case 401: {
      // El servidor dice cuál falló: la contraseña, el código o la cuenta de Google.
      const byCode = failure.message !== undefined && /código/i.test(failure.message);
      const field: DeleteAccountField = byCode ? 'code' : google ? 'idToken' : 'password';
      const fallback = google
        ? 'No pudimos confirmar tu cuenta de Google. Inténtalo de nuevo.'
        : 'La contraseña no es correcta. Revísala e inténtalo de nuevo.';
      return { field, message: failure.message || fallback };
    }
    case 403:
      return { field: 'form', message: 'Solo las cuentas de pasajero se pueden eliminar desde la app.' };
    case 423:
      return {
        field: 'form',
        message: failure.message || 'Tu cuenta está bloqueada por intentos fallidos. Inténtalo más tarde.',
      };
    case 429:
      return {
        field: 'form',
        message:
          failure.code === 'ACCOUNT_LOCKED' && failure.message
            ? failure.message
            : 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.',
      };
    default:
      return { field: 'form', message: 'No se pudo eliminar la cuenta. Inténtalo de nuevo.' };
  }
}
