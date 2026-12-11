// La dirección del backend se lee del .env (EXPO_PUBLIC_API_URL): nunca va escrita en el código.
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '');
export const API_ORIGIN = API_URL.replace(/\/api\/v1$/, '');

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface RequestOptions {
  headers?: Record<string, string>;
  // Sin esto, una red que se traga los paquetes deja la promesa pendiente para siempre.
  timeoutMs?: number;
}

// Formato oficial de listas paginadas del backend (shared/pagination.js).
export type Paged<T> = {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
};

// Recorre las páginas en secuencia; maxPages evita un bucle si el total nunca se alcanza.
export async function fetchAllPages<T>(
  fetchPage: (page: number) => Promise<Paged<T>>,
  maxPages = 20,
): Promise<T[]> {
  const items: T[] = [];
  let page = 1;
  for (;;) {
    const res = await fetchPage(page);
    items.push(...res.items);
    if (items.length >= res.total || res.items.length === 0 || page >= maxPages) return items;
    page += 1;
  }
}

export interface AuthImageSource {
  uri: string;
  headers: Record<string, string>;
}

// Error del backend con su estado HTTP y, si existe, su código (por ejemplo GUEST_LIMIT_REACHED).
export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;

  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let authToken: string | null = null;
let guestToken: string | null = null;

export function setApiAuthToken(token: string | null) {
  authToken = token;
}

export function setApiGuestToken(token: string | null) {
  guestToken = token;
}

export function getBearerToken(): string | null {
  return authToken ?? guestToken;
}

let onSessionExpired: (() => void) | null = null;

// La sesión (session.tsx) registra aquí qué debe pasar cuando el backend responde 401 con una sesión activa.
export function setSessionExpiredHandler(handler: (() => void) | null) {
  onSessionExpired = handler;
}

// Arma la cadena de consulta '?a=1&b=2' omitiendo undefined, null y cadena vacía.
export function qs<T extends { [K in keyof T]: string | number | boolean | null | undefined }>(
  params: T,
): string {
  const entries = Object.entries(params).filter(
    ([, value]) => value !== undefined && value !== null && value !== '',
  );
  if (entries.length === 0) return '';
  const query = entries
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    .join('&');
  return `?${query}`;
}

// Fuente de imagen autenticada para recursos privados servidos desde /uploads.
export function authImageSource(path: string | null | undefined): AuthImageSource | null {
  if (!path) return null;
  const uri = /^https?:\/\//i.test(path)
    ? path
    : `${API_ORIGIN}${path.startsWith('/') ? path : `/${path}`}`;
  const bearer = getBearerToken();
  const headers: Record<string, string> = bearer ? { Authorization: `Bearer ${bearer}` } : {};
  return { uri, headers };
}

const CREDENTIAL_ENDPOINTS = new Set([
  '/auth/login',
  '/auth/2fa',
  '/auth/logout',
  '/auth/google',
  '/auth/verify',
  '/auth/recovery/phone/confirm',
  '/auth/password/change',
  '/auth/2fa/enable',
  '/auth/2fa/confirm',
  '/auth/2fa/disable',
  '/me/email',
  '/me/email/verify',
  'DELETE /me',
]);

async function request<T>(
  endpoint: string,
  method: Method,
  body?: unknown,
  options?: RequestOptions,
): Promise<T> {
  if (!API_URL) {
    throw new ApiError('Falta configurar EXPO_PUBLIC_API_URL en el archivo .env', 0);
  }
  if (!API_URL.endsWith('/api/v1')) {
    throw new ApiError('EXPO_PUBLIC_API_URL debe terminar en /api/v1', 0);
  }

  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const hasCustomAuth = options?.headers?.Authorization !== undefined;
  const headers: Record<string, string> = {};
  if (!isFormData) {
    headers['Content-Type'] = 'application/json';
  }
  const bearer = getBearerToken();
  if (bearer && !hasCustomAuth) headers.Authorization = `Bearer ${bearer}`;
  if (options?.headers) {
    Object.assign(headers, options.headers);
  }

  const requestBody: BodyInit | undefined =
    body === undefined ? undefined : isFormData ? body : JSON.stringify(body);

  const controller = options?.timeoutMs ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), options?.timeoutMs) : null;
  let response: Response;
  try {
    response = await fetch(`${API_URL}${endpoint}`, {
      method,
      headers,
      body: requestBody,
      signal: controller?.signal,
    });
  } catch {
    throw new ApiError(
      'No se pudo conectar con el servidor. Revisa tu conexión y la dirección del backend.',
      0,
    );
  } finally {
    if (timer) clearTimeout(timer);
  }

  // DELETE responde 204 sin cuerpo, así que no siempre hay JSON que leer.
  const text = await response.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    // 401 con sesión activa = token vencido o sesión de invitado inválida. El backend lo marca con
    // SESSION_EXPIRED; en las rutas que comprueban una contraseña o un código, cualquier otro 401
    // es un dato mal escrito. Al cerrar sesión el vencimiento ya no importa.
    const code = data?.error?.code || data?.code;
    const sessionEnded =
      code === 'SESSION_EXPIRED'
        ? endpoint !== '/auth/logout'
        : !CREDENTIAL_ENDPOINTS.has(endpoint) && !CREDENTIAL_ENDPOINTS.has(`${method} ${endpoint}`);
    if (
      response.status === 401 &&
      !hasCustomAuth &&
      bearer !== null &&
      bearer === getBearerToken() &&
      sessionEnded
    ) {
      onSessionExpired?.();
    }
    throw new ApiError(
      data?.error?.message || data?.message || `Error ${response.status}`,
      response.status,
      code,
      data?.error?.details,
    );
  }

  return data as T;
}

export const api = {
  get: <T>(endpoint: string, options?: RequestOptions) =>
    request<T>(endpoint, 'GET', undefined, options),
  post: <T>(endpoint: string, body?: unknown, options?: RequestOptions) =>
    request<T>(endpoint, 'POST', body, options),
  put: <T>(endpoint: string, body?: unknown, options?: RequestOptions) =>
    request<T>(endpoint, 'PUT', body, options),
  patch: <T>(endpoint: string, body?: unknown, options?: RequestOptions) =>
    request<T>(endpoint, 'PATCH', body, options),
  delete: <T>(endpoint: string, options?: RequestOptions, body?: unknown) =>
    request<T>(endpoint, 'DELETE', body, options),
  upload: <T>(
    endpoint: string,
    form: FormData,
    method: 'POST' | 'PUT' | 'PATCH' = 'POST',
    options?: RequestOptions,
  ) => request<T>(endpoint, method, form, options),
};
