import { api, qs, type Paged, type RequestOptions } from './api';
import type { NotificationRelatedType } from './realtime';

export type PassengerNotificationType =
  | 'STOP_NEXT'
  | 'TRIP_ENDED_EARLY'
  | 'TRIP_CANCELLED'
  | 'ROUTE_INCIDENT'
  | 'FAVORITE_LINE_SUSPENDED'
  | 'FAVORITE_LINE_REACTIVATED'
  | (string & {});

export type AppNotificationType =
  | PassengerNotificationType
  | 'NEW_INCIDENT'
  | 'VEHICLE_OUT_OF_SERVICE'
  | 'LOCATION_STALE'
  | 'SHIFT_NOT_STARTED';

export interface AppNotification {
  id: number;
  type: AppNotificationType;
  message: string;
  payload: Record<string, unknown>;
  relatedType: NotificationRelatedType | (string & {});
  relatedId: number;
  createdAt: string;
  readAt: string | null;
}

export interface GetNotificationsParams {
  page?: number;
  pageSize?: number;
  unread?: boolean;
  type?: AppNotificationType;
}

export interface DeleteNotificationResponse {
  deleted: boolean;
}

export type PushPlatform = 'ANDROID' | 'IOS';

export interface RegisterPushTokenResponse {
  registered: boolean;
}

export function getNotifications(params: GetNotificationsParams = {}) {
  const query = qs({
    page: params.page,
    pageSize: params.pageSize,
    unread: params.unread,
    type: params.type,
  });
  return api.get<Paged<AppNotification>>(`/notifications${query}`);
}

export function markNotificationRead(id: number) {
  return api.post<AppNotification>(`/notifications/${id}/read`);
}

export function markAllNotificationsRead() {
  return api.post<{ updated: number }>('/notifications/read-all');
}

export function deleteNotification(id: number) {
  return api.delete<DeleteNotificationResponse>(`/notifications/${id}`);
}

export function registerPushToken(token: string, platform: PushPlatform) {
  return api.post<RegisterPushTokenResponse>('/push-tokens', { token, platform });
}

// Codifica el token porque los Expo push tokens incluyen corchetes ([...]).
export function unregisterPushToken(token: string, options?: RequestOptions) {
  return api.delete<void>(`/push-tokens/${encodeURIComponent(token)}`, options);
}
