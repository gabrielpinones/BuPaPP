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

interface LoginResponse {
  message: string;
  token: string;
  user: User;
}

export const isAdmin = (user: User | null) => user?.role === 'ADMIN';

export const isDriver = (user: User | null) => user?.role === 'DRIVER';

export const isPassenger = (user: User | null) => user?.role === 'PASSENGER';

export function getCurrentUser() {
  return api.get<User>('/me');
}

export async function loginUser(email: string, password: string) {
  const response = await api.post<LoginResponse>('/auth/login', {
  identifier: email,
  password,
  });
  setApiAuthToken(response.token);
  await saveItem(TOKEN_KEY, response.token);

  try {
    const user = await getCurrentUser();
    return { token: response.token, user };
  } catch (error) {
    await logoutUser();
    throw error;
  }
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

// Revoca la sesion en el backend (ACC-03) con tope de 5 s; sale igual si falla la red.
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
    // Se ignora: la sesion local se borra de todos modos.
  } finally {
    clearTimeout(timer);
    await clearLocalSession();
  }
}

export function registerAccount(data: {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}) {
  return api.post<{ registered: boolean; message: string; userId: number }>('/auth/register', {
    ...data,
    termsAccepted: true,
  });
}

export function verifyAccount(email: string, code: string) {
  return api.post('/auth/verify', { email, code });
}

export function resendVerificationCode(email: string) {
  return api.post('/auth/resend-code', { email });
}