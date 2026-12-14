import * as Crypto from 'expo-crypto';

import { api, qs, type RequestOptions } from './api';
import { getHistory } from './meService';
import type { RouteDirection } from './networkService';
import type { StopRequestCloseReason } from './realtime';
import { readItem, removeItem, saveItem } from './storage';

const ACTIVE_LINK_KEY = 'voybus_active_link_id';
const LINK_CODE_PATTERN = /\b(VB-\d{3,6})\b/i;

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

export interface LinkPreview {
  trip: LinkTripSummary;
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

// Última posición del bus mientras la vinculación está activa; `stale` = sin señal
// reciente (más antigua que stale_location_seconds). Sigue llegando aunque el mapa
// público ya oculte el bus.
export interface LinkTripPosition {
  latitude: number;
  longitude: number;
  at: string;
  stale: boolean;
}

export interface LinkState {
  id: number;
  status: 'ACTIVE' | 'CLOSED';
  endReason: LinkEndReason | null;
  linkedAt: string;
  unlinkedAt: string | null;
  trip: (LinkTripSummary & { position: LinkTripPosition | null }) | null;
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

// Muestra el bus de un código sin vincularse, para confirmarlo antes.
// Posibles errores: 404 LINK_CODE_NOT_FOUND, 429 RATE_LIMITED (gasta el mismo cupo que createLink).
export function previewLink(linkCode: string) {
  return api.get<LinkPreview>(`/links/preview${qs({ linkCode })}`);
}

// Posibles errores: 404 LINK_CODE_NOT_FOUND, 409 ALREADY_LINKED, 429 RATE_LIMITED.
export function createLink(body: CreateLinkBody) {
  return api.post<CreateLinkResponse>('/links', body);
}

export function getLink(linkId: number) {
  return api.get<LinkState>(`/links/${linkId}`);
}

export function unlink(linkId: number, options?: RequestOptions) {
  return api.post<UnlinkResponse>(`/links/${linkId}/unlink`, undefined, options);
}

// Genera una clave UUID por intento del usuario para reutilizarla en reintentos.
export function newIdempotencyKey(): string {
  return Crypto.randomUUID();
}

// Posibles errores: 409 OPEN_REQUEST_EXISTS, TOO_CLOSE_TO_STOP, STOP_ALREADY_PASSED, TRIP_NOT_IN_PROGRESS, LINKAGE_CLOSED; 429 STOP_REQUEST_LIMIT.
export function requestStop(linkId: number, body: RequestStopBody, idempotencyKey?: string) {
  const key = idempotencyKey || newIdempotencyKey();
  return api.post<CreateStopRequestResponse>(`/links/${linkId}/stop-requests`, body, {
    headers: { 'Idempotency-Key': key },
  });
}

// Solo cancela solicitudes en estado SENT (si no, responde 409 REQUEST_NOT_SENT).
export function cancelStopRequest(linkId: number, requestId: number) {
  return api.post<StopRequestItem>(`/links/${linkId}/stop-requests/${requestId}/cancel`);
}

export async function saveActiveLinkId(id: number): Promise<void> {
  await saveItem(ACTIVE_LINK_KEY, String(id));
}

export async function readActiveLinkId(): Promise<number | null> {
  const raw = await readItem(ACTIVE_LINK_KEY);
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function clearActiveLinkId(): Promise<void> {
  await removeItem(ACTIVE_LINK_KEY);
}

// Vinculación activa que provocó un 409 ALREADY_LINKED: la guardada en este dispositivo o,
// con cuenta, la que siga abierta en el historial.
export async function resolveExistingActiveLinkId(withHistory: boolean): Promise<number | null> {
  const stored = await readActiveLinkId();
  // El id guardado puede ser el de un resumen de viaje ya cerrado: solo vale si sigue activo.
  if (stored && (await isLinkActive(stored))) return stored;
  if (!withHistory) return null;
  try {
    const history = await getHistory({ page: 1, pageSize: 20 });
    const openItem = history.items.find((item) => item.unlinkedAt === null);
    return openItem?.linkageId ?? null;
  } catch {
    return null;
  }
}

async function isLinkActive(linkId: number): Promise<boolean> {
  try {
    return (await getLink(linkId)).status === 'ACTIVE';
  } catch {
    return false;
  }
}

export async function isLinkOnTrip(linkId: number, tripId: number): Promise<boolean> {
  try {
    const existing = await getLink(linkId);
    return existing.status === 'ACTIVE' && existing.trip?.id === tripId;
  } catch {
    return false;
  }
}

// Extrae VB-NNN a VB-NNNNNN (el seed usa VB-001) desde un código suelto o desde la URL del QR; devuelve en mayúsculas o null.
// Se busca en el texto completo: el URL de React Native no implementa todo searchParams.
export function extractLinkCode(scanned: string): string | null {
  const match = LINK_CODE_PATTERN.exec(scanned.trim());
  return match ? match[1].toUpperCase() : null;
}
