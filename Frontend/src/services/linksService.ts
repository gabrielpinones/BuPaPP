import * as Crypto from 'expo-crypto';

import { api } from './api';
import type { RouteDirection } from './networkService';
import type { StopRequestCloseReason } from './realtime';

export type LinkMethod = 'QR' | 'CODE';

export type LinkEndReason = 'UNLINKED' | 'TRIP_FINISHED' | 'TRIP_CANCELLED';

export type StopRequestStatus = 'SENT' | 'NEXT' | 'CLOSED';

// Contenido del QR de cada bus. Lo abre la app (app/vincular.tsx) y la
// administración lo genera con esta misma función.
export function buildLinkQrValue(linkCode: string): string {
  return `voybus://vincular?codigo=${encodeURIComponent(linkCode)}`;
}

export interface LinkTripSummary {
  id: number;
  line: { id: number; code: string; name: string };
  direction: RouteDirection;
  vehicleIdentifier: string;
}

export interface PendingTripStop {
  tripStopId: number;
  stopId: number;
  code: string;
  name: string;
  stopOrder: number;
  latitude: number;
  longitude: number;
}

export interface StopRequestItem {
  id: number;
  stopId: number;
  stop: { code: string; name: string } | null;
  status: StopRequestStatus;
  closeReason: StopRequestCloseReason | null;
  requestedAt: string;
  closedAt: string | null;
}

export interface CreateLinkBody {
  linkCode: string;
  method: LinkMethod;
}

export interface CreateLinkResponse {
  linkage: {
    id: number;
    tripId: number;
    method: LinkMethod;
    linkedAt: string;
  };
  trip: LinkTripSummary;
  stops: PendingTripStop[];
}

export interface LinkState {
  id: number;
  status: 'ACTIVE' | 'CLOSED';
  endReason: LinkEndReason | null;
  linkedAt: string;
  unlinkedAt: string | null;
  trip: LinkTripSummary | null;
  stops: PendingTripStop[];
  requests: StopRequestItem[];
}

export interface UnlinkResponse {
  id: number;
  unlinkedAt: string;
  endReason: 'UNLINKED';
  closedRequests: number;
}

export interface RequestStopBody {
  stopId: number;
}

export interface CreateStopRequestResponse {
  request: StopRequestItem;
  duplicated: boolean;
}

export function createLink(body: CreateLinkBody) {
  return api.post<CreateLinkResponse>('/links', body);
}

export function getLink(linkId: number) {
  return api.get<LinkState>(`/links/${linkId}`);
}

export function unlink(linkId: number) {
  return api.post<UnlinkResponse>(`/links/${linkId}/unlink`);
}

// Genera una clave UUID por intento o reutiliza la recibida en reintentos (C50).
export function requestStop(linkId: number, body: RequestStopBody, idempotencyKey?: string) {
  const key = idempotencyKey || Crypto.randomUUID();
  return api.post<CreateStopRequestResponse>(`/links/${linkId}/stop-requests`, body, {
    headers: { 'Idempotency-Key': key },
  });
}

export function cancelStopRequest(linkId: number, requestId: number) {
  return api.post<StopRequestItem>(`/links/${linkId}/stop-requests/${requestId}/cancel`);
}
