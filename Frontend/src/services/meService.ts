import { Platform } from 'react-native';

import { api, qs, type Paged } from './api';
import type { User } from './authService';
import type { LinkEndReason, StopRequestStatus } from './linksService';
import type { RouteDirection } from './networkService';
import type { StopRequestCloseReason } from './realtime';

// Fecha calendario sin hora ni zona (YYYY-MM-DD) usada en filtros de historial.
export type PlainDate = string;

export type ThemePreference = 'LIGHT' | 'DARK' | 'AUTO';

export interface UpdateProfileInput {
  name?: string;
  alias?: string | null;
}

export interface ProfilePhotoAsset {
  uri: string;
  mimeType?: string | null;
  fileName?: string | null;
}

export interface RequestEmailChangeInput {
  newEmail: string;
  password: string;
}

export interface RequestEmailChangeResponse {
  sent: boolean;
}

export interface UserPreferences {
  language: 'es' | (string & {});
  theme: ThemePreference;
  notificationsByType: Record<string, boolean>;
  configurableTypes: string[];
  lockedTypes: string[];
  updatedAt: string;
}

export interface UpdatePreferencesInput {
  theme: ThemePreference;
  notificationsByType?: Record<string, boolean>;
}

export interface FavoriteLine {
  id: number;
  code: string;
  name: string;
  color: string;
  status: 'ACTIVE' | 'SUSPENDED';
}

export interface FavoriteStop {
  id: number;
  code: string;
  name: string;
  latitude: number;
  longitude: number;
  isActive: boolean;
}

export interface FavoritesResponse {
  lines: FavoriteLine[];
  stops: FavoriteStop[];
}

export interface FavoriteAddedResponse {
  added: boolean;
}

export interface FavoriteRemovedResponse {
  removed: boolean;
}

export interface GetHistoryParams {
  page?: number;
  pageSize?: number;
  // Ambos límites (from y to) en formato YYYY-MM-DD (hora de Chile) son requeridos para filtrar.
  from?: PlainDate;
  to?: PlainDate;
  lineId?: number;
}

export interface HistoryStopRequest {
  id: number;
  status: StopRequestStatus;
  closeReason: StopRequestCloseReason | null;
  requestedAt: string;
  closedAt: string | null;
  stop: { id: number; code: string; name: string };
}

export interface HistoryItem {
  linkageId: number;
  linkedAt: string;
  unlinkedAt: string | null;
  endReason: LinkEndReason | null;
  line: { id: number; code: string; name: string; color: string } | null;
  direction: RouteDirection | null;
  requests: HistoryStopRequest[];
}

let santiagoDateFormatter: Intl.DateTimeFormat | null = null;

// Se crea al primer uso: si el motor no trae la zona horaria, se usa la fecha local como respaldo.
function formatSantiagoParts(date: Date) {
  try {
    santiagoDateFormatter ??= new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Santiago',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const parts = santiagoDateFormatter.formatToParts(date);
    const pick = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((part) => part.type === type)?.value;
    const year = pick('year');
    const month = pick('month');
    const day = pick('day');
    if (year && month && day) return { year, month, day };
  } catch {
    // Sin soporte de zona horaria en Intl: se continúa con la fecha local.
  }
  return {
    year: String(date.getFullYear()),
    month: String(date.getMonth() + 1).padStart(2, '0'),
    day: String(date.getDate()).padStart(2, '0'),
  };
}

// Convierte un instante Date a YYYY-MM-DD en horario de Chile sin depender de la zona del teléfono.
export function toPlainDate(date: Date): PlainDate {
  if (Number.isNaN(date.getTime())) {
    throw new RangeError('La fecha no es válida. Elige una fecha del calendario.');
  }
  const { year, month, day } = formatSantiagoParts(date);
  return `${year}-${month}-${day}`;
}

// Arma el mapa completo con un cambio puntual porque PUT /me/preferences reemplaza el mapa guardado.
export function buildNotificationsMap(
  current: Pick<UserPreferences, 'notificationsByType'>,
  type: string,
  enabled: boolean,
): Record<string, boolean> {
  return {
    ...current.notificationsByType,
    [type]: enabled,
  };
}

// 409 CONFLICT si el alias ya está en uso.
export function updateProfile(data: UpdateProfileInput) {
  return api.patch<User>('/me', data);
}

// Sube foto de perfil en campo 'photo' (JPEG o PNG, hasta 2 MB).
export async function uploadPhoto(asset: ProfilePhotoAsset) {
  const form = new FormData();
  const type = asset.mimeType || 'image/jpeg';
  const ext = type === 'image/png' ? 'png' : 'jpg';
  const name = asset.fileName || `perfil.${ext}`;

  if (Platform.OS === 'web') {
    let blob: Blob;
    try {
      const response = await fetch(asset.uri);
      blob = await response.blob();
    } catch (err) {
      throw new Error('La imagen seleccionada no se abrió. Elige otra foto e intenta de nuevo.', {
        cause: err,
      });
    }
    form.append('photo', blob, name);
  } else {
    form.append('photo', { uri: asset.uri, name, type } as unknown as Blob);
  }

  return api.upload<User>('/me/photo', form);
}

export function deletePhoto() {
  return api.delete<User>('/me/photo');
}

export function requestEmailChange(data: RequestEmailChangeInput) {
  return api.put<RequestEmailChangeResponse>('/me/email', {
    newEmail: data.newEmail.trim().toLowerCase(),
    password: data.password,
  });
}

export function verifyEmailChange(code: string) {
  return api.post<User>('/me/email/verify', { code });
}

export interface DeleteAccountBody {
  password?: string;
  idToken?: string;
  code?: string;
}

// 204 sin cuerpo. 401 clave o código incorrectos, 403 no es pasajero, 429 bloqueo o límite.
export function deleteAccount(body: DeleteAccountBody) {
  return api.delete<null>('/me', undefined, body);
}

export function getPreferences() {
  return api.get<UserPreferences>('/me/preferences');
}

// Atención: notificationsByType reemplaza el mapa completo guardado en el servidor (no hace merge).
export function updatePreferences(data: UpdatePreferencesInput) {
  return api.put<UserPreferences>('/me/preferences', data);
}

export function getFavorites() {
  return api.get<FavoritesResponse>('/me/favorites');
}

export function addFavoriteLine(lineId: number) {
  return api.put<FavoriteAddedResponse>(`/me/favorites/lines/${lineId}`);
}

export function removeFavoriteLine(lineId: number) {
  return api.delete<FavoriteRemovedResponse>(`/me/favorites/lines/${lineId}`);
}

export function addFavoriteStop(stopId: number) {
  return api.put<FavoriteAddedResponse>(`/me/favorites/stops/${stopId}`);
}

export function removeFavoriteStop(stopId: number) {
  return api.delete<FavoriteRemovedResponse>(`/me/favorites/stops/${stopId}`);
}

export function getHistory(params: GetHistoryParams = {}) {
  const query = qs({
    page: params.page,
    pageSize: params.pageSize,
    from: params.from,
    to: params.to,
    lineId: params.lineId,
  });
  return api.get<Paged<HistoryItem>>(`/me/history${query}`);
}
