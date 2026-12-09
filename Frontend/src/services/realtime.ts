import { io, type Socket } from 'socket.io-client';

import { API_ORIGIN, getBearerToken } from './api';

const ACK_TIMEOUT_MS = 5000;
<<<<<<< HEAD
=======
const SERVER_DISCONNECT_COOLDOWN_MS = 30_000;
const RATE_LIMIT_DELAYS_MS = [1000, 2000, 4000];
>>>>>>> origin/front/pasajero

export type RealtimeDirection = 'OUTBOUND' | 'INBOUND';

export type StopRequestCloseReason =
  | 'STOP_PASSED'
  | 'TRIP_FINISHED'
  | 'TRIP_CANCELLED'
  | 'UNLINKED'
  | 'CANCELLED_BY_PASSENGER'
  | 'UNREGISTERED_PASS';

export type NotificationType =
  | 'STOP_NEXT'
  | 'TRIP_ENDED_EARLY'
  | 'TRIP_CANCELLED'
  | 'ROUTE_INCIDENT'
  | 'FAVORITE_LINE_SUSPENDED'
  | 'FAVORITE_LINE_REACTIVATED'
  | 'SHIFT_UPCOMING'
  | 'ASSIGNMENT_CHANGED'
  | 'GPS_LOST'
  | 'VEHICLE_STATUS_CHANGED'
  | 'SHIFT_NOT_STARTED'
  | 'NEW_INCIDENT'
  | 'VEHICLE_OUT_OF_SERVICE'
  | 'LOCATION_STALE';

export type NotificationRelatedType = 'trip' | 'line' | 'shift' | 'vehicle' | 'incident';

export interface VehiclePositionEvent {
  tripId: number;
  lineId: number;
  direction: RealtimeDirection;
  vehicleIdentifier: string;
  latitude: number;
  longitude: number;
  at: string;
}

export interface TripEndedEvent {
  tripId: number;
  lineId: number;
  status: 'FINISHED' | 'CANCELLED';
  endReason: string | null;
  endedAt: string | null;
}

export interface RequestStatusEvent {
  tripId: number;
  requestId: number;
  linkageId?: number;
  status: 'NEXT' | 'CLOSED';
  closeReason?: StopRequestCloseReason;
  stop?: { code: string; name: string };
}

export interface StopRequestedEvent {
  tripId: number;
  requestId: number;
  status: 'SENT' | 'NEXT';
  stop: { id: number; code: string; name: string };
}

export interface NotificationNewEvent {
  id: number;
  type: NotificationType;
  message: string;
  payload: Record<string, unknown>;
  relatedType: NotificationRelatedType;
  relatedId: number;
  createdAt: string;
  readAt: string | null;
}

export type RealtimeEventMap = {
  'vehicle:position': VehiclePositionEvent;
  'trip:ended': TripEndedEvent;
  'request:status': RequestStatusEvent;
  'stop:requested': StopRequestedEvent;
  'notification:new': NotificationNewEvent;
};

export type RealtimeEventName = keyof RealtimeEventMap;

interface RoomAck {
  ok: boolean;
  error?: string;
}

type ServerToClientEvents = {
  'vehicle:position': (payload: VehiclePositionEvent) => void;
  'trip:ended': (payload: TripEndedEvent) => void;
  'request:status': (payload: RequestStatusEvent) => void;
  'stop:requested': (payload: StopRequestedEvent) => void;
  'notification:new': (payload: NotificationNewEvent) => void;
};

type ClientToServerEvents = {
  'line:subscribe': (payload: { lineId: number }, ack: (response: RoomAck) => void) => void;
  'line:unsubscribe': (payload: { lineId: number }) => void;
  'trip:subscribe': (payload: { tripId: number }, ack: (response: RoomAck) => void) => void;
  'trip:unsubscribe': (payload: { tripId: number }) => void;
};

type RealtimeSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
type AnyRealtimeListener = (payload: never) => void;

let socket: RealtimeSocket | null = null;
let currentToken: string | null = null;
<<<<<<< HEAD
=======
let lastServerDisconnectRetryAt = 0;
let serverDisconnectRetryTimer: ReturnType<typeof setTimeout> | null = null;
let onAuthLost: (() => void) | null = null;

export function setRealtimeAuthLostHandler(handler: (() => void) | null): void {
  onAuthLost = handler;
}
>>>>>>> origin/front/pasajero

// Salas activas que se re-suscriben automáticamente tras una reconexión.
const activeLines = new Set<number>();
const activeTrips = new Set<number>();
const inFlightLines = new Set<number>();
const inFlightTrips = new Set<number>();
// Pantallas que siguen cada línea: al volver de un detalle, la pantalla de atrás se suscribe
// antes de que el detalle se desmonte, y su unsubscribe no debe dejarla sin eventos.
const lineSubscribers = new Map<number, number>();

const listeners: Record<RealtimeEventName, Set<AnyRealtimeListener>> = {
  'vehicle:position': new Set(),
  'trip:ended': new Set(),
  'request:status': new Set(),
  'stop:requested': new Set(),
  'notification:new': new Set(),
};

function dispatch<K extends RealtimeEventName>(event: K, payload: RealtimeEventMap[K]): void {
  for (const cb of [...listeners[event]]) {
    (cb as (data: RealtimeEventMap[K]) => void)(payload);
  }
}

<<<<<<< HEAD
function emitLineSubscribe(target: RealtimeSocket, lineId: number): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    target.timeout(ACK_TIMEOUT_MS).emit('line:subscribe', { lineId }, (err, response) => {
      if (err) {
        resolve(false);
        return;
      }
      resolve(Boolean(response?.ok));
=======
function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function emitLineSubscribe(target: RealtimeSocket, lineId: number): Promise<RoomAck | null> {
  return new Promise<RoomAck | null>((resolve) => {
    target.timeout(ACK_TIMEOUT_MS).emit('line:subscribe', { lineId }, (err, response) => {
      if (err) {
        resolve(null);
        return;
      }
      resolve(response ?? null);
>>>>>>> origin/front/pasajero
    });
  });
}

<<<<<<< HEAD
function emitTripSubscribe(target: RealtimeSocket, tripId: number): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    target.timeout(ACK_TIMEOUT_MS).emit('trip:subscribe', { tripId }, (err, response) => {
      if (err) {
        resolve(false);
        return;
      }
      resolve(Boolean(response?.ok));
=======
function emitTripSubscribe(target: RealtimeSocket, tripId: number): Promise<RoomAck | null> {
  return new Promise<RoomAck | null>((resolve) => {
    target.timeout(ACK_TIMEOUT_MS).emit('trip:subscribe', { tripId }, (err, response) => {
      if (err) {
        resolve(null);
        return;
      }
      resolve(response ?? null);
>>>>>>> origin/front/pasajero
    });
  });
}

<<<<<<< HEAD
=======
async function subscribeWithRetry(
  target: RealtimeSocket,
  activeSet: Set<number>,
  id: number,
  emit: (target: RealtimeSocket, id: number) => Promise<RoomAck | null>,
  unsubscribeEvent: 'line:unsubscribe' | 'trip:unsubscribe',
): Promise<boolean> {
  let ack = await emit(target, id);
  for (const delayMs of RATE_LIMIT_DELAYS_MS) {
    if (ack?.ok || ack?.error !== 'RATE_LIMITED') break;
    if (socket !== target || !activeSet.has(id)) return false;
    await waitMs(delayMs);
    if (socket !== target || !activeSet.has(id)) return false;
    ack = await emit(target, id);
  }
  if (ack?.ok) {
    // Si se desuscribió mientras llegaba el ack, el servidor ya unió el socket a la sala.
    if (socket === target && !activeSet.has(id)) {
      if (unsubscribeEvent === 'line:unsubscribe') {
        target.emit('line:unsubscribe', { lineId: id });
      } else {
        target.emit('trip:unsubscribe', { tripId: id });
      }
      return false;
    }
    return true;
  }
  return false;
}

>>>>>>> origin/front/pasajero
async function resubscribeRooms(target: RealtimeSocket): Promise<void> {
  for (const lineId of [...activeLines]) {
    if (socket !== target) return;
    if (inFlightLines.has(lineId)) continue;
<<<<<<< HEAD
    void emitLineSubscribe(target, lineId);
=======
    void subscribeWithRetry(target, activeLines, lineId, emitLineSubscribe, 'line:unsubscribe');
>>>>>>> origin/front/pasajero
  }
  // El servidor autoriza una suscripción a viaje a la vez por socket, así que se envían en serie.
  for (const tripId of [...activeTrips]) {
    if (socket !== target) return;
    if (inFlightTrips.has(tripId)) continue;
<<<<<<< HEAD
    await emitTripSubscribe(target, tripId);
=======
    await subscribeWithRetry(target, activeTrips, tripId, emitTripSubscribe, 'trip:unsubscribe');
>>>>>>> origin/front/pasajero
  }
}

function teardownSocket(): void {
<<<<<<< HEAD
=======
  if (serverDisconnectRetryTimer !== null) {
    clearTimeout(serverDisconnectRetryTimer);
    serverDisconnectRetryTimer = null;
  }
>>>>>>> origin/front/pasajero
  if (!socket) return;
  socket.removeAllListeners();
  socket.disconnect();
  socket = null;
  currentToken = null;
<<<<<<< HEAD
=======
  lastServerDisconnectRetryAt = 0;
>>>>>>> origin/front/pasajero
  inFlightLines.clear();
  inFlightTrips.clear();
}

// Conecta a Socket.IO con el JWT actual (cuenta o invitado) y reconecta si el token cambió.
export function connectRealtime(): void {
  const token = getBearerToken();
  if (!token || !API_ORIGIN) {
    disconnectRealtime();
    return;
  }

  if (socket && currentToken === token) {
    if (!socket.connected && !socket.active) {
      socket.connect();
    }
    return;
  }

  teardownSocket();

  const nextSocket: RealtimeSocket = io(API_ORIGIN, {
    transports: ['websocket'],
    auth: { token },
    forceNew: true,
  });

  nextSocket.on('connect', () => {
    void resubscribeRooms(nextSocket);
  });

<<<<<<< HEAD
=======
  nextSocket.on('connect_error', (err) => {
    if (socket !== nextSocket) return;
    if (err.message === 'unauthorized') {
      const failedToken = currentToken;
      teardownSocket();
      // Evita que un socket de la sesión anterior cierre la sesión nueva.
      if (failedToken !== null && failedToken === getBearerToken()) {
        onAuthLost?.();
      }
    }
  });

  nextSocket.on('disconnect', (reason) => {
    if (socket !== nextSocket) return;
    // El servidor cierra el socket al vencer o revocarse el token; un reintento confirma si sigue válido.
    if (reason === 'io server disconnect') {
      const now = Date.now();
      const elapsed = now - lastServerDisconnectRetryAt;
      if (elapsed < SERVER_DISCONNECT_COOLDOWN_MS) {
        if (serverDisconnectRetryTimer !== null) return;
        serverDisconnectRetryTimer = setTimeout(() => {
          serverDisconnectRetryTimer = null;
          if (socket === nextSocket && !nextSocket.connected) {
            lastServerDisconnectRetryAt = Date.now();
            nextSocket.connect();
          }
        }, SERVER_DISCONNECT_COOLDOWN_MS - elapsed);
        return;
      }
      lastServerDisconnectRetryAt = now;
      nextSocket.connect();
    }
  });

>>>>>>> origin/front/pasajero
  nextSocket.on('vehicle:position', (payload) => dispatch('vehicle:position', payload));
  nextSocket.on('trip:ended', (payload) => dispatch('trip:ended', payload));
  nextSocket.on('request:status', (payload) => dispatch('request:status', payload));
  nextSocket.on('stop:requested', (payload) => dispatch('stop:requested', payload));
  nextSocket.on('notification:new', (payload) => dispatch('notification:new', payload));

  socket = nextSocket;
  currentToken = token;
}

// Cierra la conexión en tiempo real y limpia las salas activas de la sesión anterior.
export function disconnectRealtime(): void {
  activeLines.clear();
  activeTrips.clear();
  lineSubscribers.clear();
  teardownSocket();
}

export async function subscribeLine(lineId: number): Promise<boolean> {
  lineSubscribers.set(lineId, (lineSubscribers.get(lineId) ?? 0) + 1);
  const target = socket;
  if (!target) return false;
  activeLines.add(lineId);
  inFlightLines.add(lineId);
  try {
<<<<<<< HEAD
    const ok = await emitLineSubscribe(target, lineId);
=======
    const ok = await subscribeWithRetry(
      target,
      activeLines,
      lineId,
      emitLineSubscribe,
      'line:unsubscribe',
    );
>>>>>>> origin/front/pasajero
    if (!ok && socket === target && target.connected) {
      activeLines.delete(lineId);
    }
    return ok;
  } finally {
    inFlightLines.delete(lineId);
  }
}

export function unsubscribeLine(lineId: number): void {
  const remaining = (lineSubscribers.get(lineId) ?? 0) - 1;
  if (remaining > 0) {
    lineSubscribers.set(lineId, remaining);
    return;
  }
  lineSubscribers.delete(lineId);
  activeLines.delete(lineId);
  socket?.emit('line:unsubscribe', { lineId });
}

export async function subscribeTrip(tripId: number): Promise<boolean> {
  const target = socket;
  if (!target) return false;
  activeTrips.add(tripId);
  inFlightTrips.add(tripId);
  try {
<<<<<<< HEAD
    const ok = await emitTripSubscribe(target, tripId);
=======
    const ok = await subscribeWithRetry(
      target,
      activeTrips,
      tripId,
      emitTripSubscribe,
      'trip:unsubscribe',
    );
>>>>>>> origin/front/pasajero
    if (!ok && socket === target && target.connected) {
      activeTrips.delete(tripId);
    }
    return ok;
  } finally {
    inFlightTrips.delete(tripId);
  }
}

export function unsubscribeTrip(tripId: number): void {
  activeTrips.delete(tripId);
  socket?.emit('trip:unsubscribe', { tripId });
}

export function onRealtime<K extends RealtimeEventName>(
  event: K,
  cb: (payload: RealtimeEventMap[K]) => void,
): () => void {
  const bucket = listeners[event];
  const listener = cb as AnyRealtimeListener;
  bucket.add(listener);
  return () => {
    bucket.delete(listener);
  };
}
