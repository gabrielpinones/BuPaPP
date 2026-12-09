import { ApiError, api, setApiAuthToken } from './api';
import { readItem, removeItem, saveItem } from './storage';

const TOKEN_KEY = 'voybus_token';

export type UserRole = 'PASSENGER' | 'DRIVER' | 'ADMIN';

export interface User {
  id: number;
  role: UserRole;
  name: string;
  alias?: string | null;
  email: string | null;
  phone: string | null;
  authProvider?: string;
  photoUrl?: string | null;
  verifiedAt?: string | null;
  twoFactorEnabled?: boolean;
  createdAt?: string;
}

export interface AuthSessionResponse {
  user: User;
  token: string;
  expiresAt: string;
}

export interface TwoFactorChallengeResponse {
  twoFactorRequired: true;
  pendingToken: string;
}

export type LoginResponse = AuthSessionResponse | TwoFactorChallengeResponse;

export type LoginResult =
  | { status: 'ok'; token: string; user: User }
  | { status: '2fa'; pendingToken: string };

export const isAdmin = (user: User | null) => user?.role === 'ADMIN';

export const isDriver = (user: User | null) => user?.role === 'DRIVER';

<<<<<<< HEAD
export const isPassenger = (user: User | null) => user?.role === 'PASSENGER';
=======
>>>>>>> origin/front/pasajero

// Normaliza correo o teléfono chileno al formato E.164 esperado por el backend (+569...).
export function normalizeIdentifier(input: string): string {
  const trimmed = input.trim();
  if (trimmed.includes('@')) {
    return trimmed.toLowerCase();
  }
  if (trimmed.startsWith('+')) {
    return trimmed.replace(/[\s-]+/g, '');
  }
  if (/^[\d\s-]+$/.test(trimmed)) {
    const digits = trimmed.replace(/[\s-]+/g, '');
    if (digits.length === 9 && digits.startsWith('9')) {
      return `+56${digits}`;
    }
    if (digits.length === 11 && digits.startsWith('56')) {
      return `+${digits}`;
    }
  }
  return trimmed;
}

export function getCurrentUser() {
  return api.get<User>('/me');
}

async function saveSessionToken(token: string) {
  setApiAuthToken(token);
  await saveItem(TOKEN_KEY, token);

  try {
    const user = await getCurrentUser();
    return { token, user };
  } catch (error) {
    await logoutUser();
    throw error;
  }
}

export async function loginUser(identifier: string, password: string): Promise<LoginResult> {
  const response = await api.post<LoginResponse>('/auth/login', {
    identifier: normalizeIdentifier(identifier),
    password,
  });

  if ('twoFactorRequired' in response) {
    return { status: '2fa', pendingToken: response.pendingToken };
  }

  const session = await saveSessionToken(response.token);
  return { status: 'ok', ...session };
}

export async function completeTwoFactorLogin(pendingToken: string, code: string) {
  const response = await api.post<AuthSessionResponse>('/auth/2fa', {
    pendingToken,
    code,
  });
  return saveSessionToken(response.token);
}

export async function restoreSession() {
  const token = await readItem(TOKEN_KEY);
  if (!token) return null;

  setApiAuthToken(token);
  try {
    const user = await getCurrentUser();
    return { token, user };
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      await clearLocalSession();
    }
    return null;
  }
}

// Cierre solo local: sin red, para cuando el token ya no sirve.
export async function clearLocalSession() {
  setApiAuthToken(null);
  await removeItem(TOKEN_KEY);
}

// Revoca la sesión en el backend (ACC-03) con tope de 5 s; sale igual si falla la red.
export async function logoutUser() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      api.post('/auth/logout'),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), 5000);
      }),
    ]);
  } catch {
    // Se ignora: la sesión local se borra de todos modos.
  } finally {
    clearTimeout(timer);
    await clearLocalSession();
  }
}

export interface RegisterResponse {
  registered: boolean;
  message: string;
  userId: number;
}

export interface RegisterAccountInput {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}

export interface RegisterPhoneInput {
  name: string;
  phone: string;
  password: string;
  confirmPassword: string;
}

export interface VerifyAccountResponse {
  verified?: boolean;
  message?: string;
}

export interface MessageResponse {
  message: string;
}

export interface GoogleAuthSessionResponse extends AuthSessionResponse {
  isNew: boolean;
}

export type GoogleLoginResponse = GoogleAuthSessionResponse | TwoFactorChallengeResponse;

export interface ChangePasswordInput {
  currentPassword: string;
  password: string;
  confirmPassword: string;
}

export interface ChangePasswordResponse {
  changed: boolean;
}

export interface ConfirmPhoneRecoveryInput {
  phone: string;
  code: string;
  password: string;
  confirmPassword: string;
}

export interface ConfirmPhoneRecoveryResponse {
  reset: boolean;
}

export type EnableTwoFactorInput = { password: string } | { idToken: string };

export interface EnableTwoFactorResponse {
  secret: string;
  keyUri: string;
}

export interface ConfirmTwoFactorSetupResponse {
  enabled: boolean;
}

export interface DisableTwoFactorResponse {
  disabled: boolean;
}

function identifierPayload(identifier: string): { email: string } | { phone: string } {
  const normalized = normalizeIdentifier(identifier);
  return normalized.includes('@') ? { email: normalized } : { phone: normalized };
}

export function registerAccount(data: RegisterAccountInput) {
  return api.post<RegisterResponse>('/auth/register', {
    ...data,
    termsAccepted: true,
  });
}

export function registerPhone(data: RegisterPhoneInput) {
  return api.post<RegisterResponse>('/auth/register/phone', {
    ...data,
    phone: normalizeIdentifier(data.phone),
    termsAccepted: true,
  });
}

export function verifyAccount(identifier: string, code: string) {
  return api.post<VerifyAccountResponse>('/auth/verify', {
    ...identifierPayload(identifier),
    code,
  });
}

export function resendVerificationCode(identifier: string) {
  return api.post<MessageResponse>('/auth/resend-code', identifierPayload(identifier));
}

export async function loginWithGoogle(idToken: string): Promise<LoginResult> {
  const response = await api.post<GoogleLoginResponse>('/auth/google', { idToken });

  if ('twoFactorRequired' in response) {
    return { status: '2fa', pendingToken: response.pendingToken };
  }

  const session = await saveSessionToken(response.token);
  return { status: 'ok', ...session };
}

export function forgotPassword(email: string) {
  return api.post<MessageResponse>('/auth/password/forgot', {
    email: email.trim().toLowerCase(),
  });
}

// El backend revoca todas las sesiones (incluida la actual): la pantalla debe llamar session.endLocalSession después.
export function changePassword(data: ChangePasswordInput) {
  return api.post<ChangePasswordResponse>('/auth/password/change', data);
}

export function requestPhoneRecovery(phone: string) {
  return api.post<MessageResponse>('/auth/recovery/phone', {
    phone: normalizeIdentifier(phone),
  });
}

export function confirmPhoneRecovery(data: ConfirmPhoneRecoveryInput) {
  return api.post<ConfirmPhoneRecoveryResponse>('/auth/recovery/phone/confirm', {
    ...data,
    phone: normalizeIdentifier(data.phone),
  });
}

export function enableTwoFactor(input: EnableTwoFactorInput) {
  return api.post<EnableTwoFactorResponse>('/auth/2fa/enable', input);
}

export function confirmTwoFactorSetup(code: string) {
  return api.post<ConfirmTwoFactorSetupResponse>('/auth/2fa/confirm', { code });
}

export function disableTwoFactor(code: string) {
  return api.post<DisableTwoFactorResponse>('/auth/2fa/disable', { code });
}
