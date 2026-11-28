import { useIsFocused } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';

import { SIGNAL_AGE_REFRESH_MS } from '@/components/passenger/stopRequestCopy';
import { ApiError } from '@/services/api';
import {
  clearActiveLinkId,
  getLink,
  readActiveLinkId,
  saveActiveLinkId,
  unlink,
  type CreateLinkResponse,
  type LinkState,
  type LinkTripPosition,
  type LinkTripSummary,
  type StopRequestItem,
} from '@/services/linksService';
import { getLine, type LineDetail } from '@/services/networkService';
import {
  connectRealtime,
  onRealtime,
  subscribeTrip,
  unsubscribeTrip,
} from '@/services/realtime';
import { useSession } from '@/services/session';

export interface ClosedTripSummary {
  linkId: number;
  endReason: 'TRIP_FINISHED' | 'TRIP_CANCELLED';
  trip: LinkTripSummary;
  lineDetail: LineDetail | null;
  latestRequest: StopRequestItem | null;
}

export interface ActiveTripSnapshot {
  phase: 'idle' | 'loading' | 'active' | 'closed' | 'error';
  linkId: number | null;
  link: LinkState | null;
  lineDetail: LineDetail | null;
  loadError: { title: string; message?: string } | null;
  closedSummary: ClosedTripSummary | null;
  signalTick: number;
}

const lineDetailCache = new Map<number, LineDetail>();
const lineDetailInFlight = new Map<number, Promise<LineDetail | null>>();

export function getCachedLineDetail(lineId: number): LineDetail | null {
  return lineDetailCache.get(lineId) ?? null;
}

export function fetchLineDetailCached(lineId: number): Promise<LineDetail | null> {
  const cached = lineDetailCache.get(lineId);
  if (cached) return Promise.resolve(cached);
  const existing = lineDetailInFlight.get(lineId);
  if (existing) return existing;

  const promise = getLine(lineId)
    .then((detail) => {
      lineDetailCache.set(lineId, detail);
      return detail;
    })
    .catch(() => null)
    .finally(() => {
      lineDetailInFlight.delete(lineId);
    });
  lineDetailInFlight.set(lineId, promise);
  return promise;
}

export function useLineDetailCached(lineId: number | null): LineDetail | null {
  const [loaded, setLoaded] = useState<LineDetail | null>(null);
  const cached = lineId !== null ? getCachedLineDetail(lineId) : null;

  useEffect(() => {
    if (lineId === null || getCachedLineDetail(lineId)) return;
    let active = true;
    void fetchLineDetailCached(lineId).then((detail) => {
      if (active && detail) setLoaded(detail);
    });
    return () => {
      active = false;
    };
  }, [lineId]);

  if (lineId === null) return null;
  if (cached) return cached;
  return loaded?.id === lineId ? loaded : null;
}

// Almacén compartido entre Mapa (home) y Viaje: evita doble suscripción a trip:{id}
// y mantiene sincronizados la tarjeta del mapa y la hoja del viaje.
let state: ActiveTripSnapshot = {
  phase: 'idle',
  linkId: null,
  link: null,
  lineDetail: null,
  loadError: null,
  closedSummary: null,
  signalTick: Date.now(),
};

const IDLE_SNAPSHOT: ActiveTripSnapshot = {
  phase: 'idle',
  linkId: null,
  link: null,
  lineDetail: null,
  loadError: null,
  closedSummary: null,
  signalTick: 0,
};

const storeListeners = new Set<() => void>();
let currentSessionKey: string | null = null;
let syncSeq = 0;
let inFlightLinkPromise: Promise<void> | null = null;
let inFlightLinkId: number | null = null;
let inFlightSeq = 0;
// Vinculación a resincronizar cuando termine la getLink en vuelo cuya respuesta ya no vale.
let pendingResyncLinkId: number | null = null;

let mountedConsumers = 0;
let focusedConsumers = 0;
let subscribedTripId: number | null = null;
let subscribingTripId: number | null = null;
let realtimeUnsubs: (() => void)[] = [];
let refreshInterval: ReturnType<typeof setInterval> | null = null;
let appVisibilityCleanup: (() => void) | null = null;
let isAppVisible = true;

function emitChange(): void {
  for (const listener of [...storeListeners]) {
    listener();
  }
}

function setState(patch: Partial<ActiveTripSnapshot>): void {
  state = { ...state, ...patch };
  emitChange();
}

function subscribeStore(listener: () => void): () => void {
  storeListeners.add(listener);
  return () => {
    storeListeners.delete(listener);
  };
}

function getSnapshot(): ActiveTripSnapshot {
  return state;
}

// La respuesta de la getLink en vuelo deja de aplicarse. La petición no se repite en
// paralelo: syncActiveLink encadena una sola más cuando termine.
function invalidateInFlightSync(): void {
  syncSeq += 1;
  pendingResyncLinkId = null;
}

// Borra el id guardado solo si sigue siendo el de esta vinculación y nadie activó otra
// mientras tanto (una vinculación nueva no debe perder su id por una respuesta vieja).
async function clearSavedLinkIfCurrent(linkId: number, seq: number): Promise<void> {
  const saved = await readActiveLinkId();
  if (seq !== syncSeq || saved !== linkId) return;
  await clearActiveLinkId();
}

function teardownTripRealtime(): void {
  for (const off of realtimeUnsubs) {
    off();
  }
  realtimeUnsubs = [];
  if (subscribedTripId !== null) {
    unsubscribeTrip(subscribedTripId);
    subscribedTripId = null;
  }
  subscribingTripId = null;
}

function stopRefreshTimer(): void {
  if (refreshInterval !== null) {
    clearInterval(refreshInterval);
    refreshInterval = null;
  }
}

function parseTimestamp(at: string | null | undefined): number {
  if (!at) return 0;
  const ms = Date.parse(at);
  return Number.isNaN(ms) ? 0 : ms;
}

function mergeTripPosition(
  incoming: LinkTripPosition | null,
  previous: LinkTripPosition | null,
  requestStartedAt: number,
): LinkTripPosition | null {
  if (
    previous &&
    !previous.stale &&
    parseTimestamp(previous.at) >= requestStartedAt &&
    (!incoming || parseTimestamp(previous.at) > parseTimestamp(incoming.at))
  ) {
    return previous;
  }
  return incoming;
}

async function ensureLineForActive(lineId: number): Promise<void> {
  const detail = await fetchLineDetailCached(lineId);
  if (detail && state.link?.trip?.line.id === lineId) {
    setState({ lineDetail: detail });
  }
}

function ensureRealtimeListeners(): void {
  if (realtimeUnsubs.length > 0) return;

  const offPosition = onRealtime('vehicle:position', (payload) => {
    if (state.phase !== 'active' || !state.link?.trip) return;
    if (payload.tripId !== state.link.trip.id) return;

    const wasStale = state.link.trip.position?.stale === true;
    const nextPos: LinkTripPosition = {
      latitude: payload.latitude,
      longitude: payload.longitude,
      at: payload.at,
      stale: false,
    };
    setState({
      link: {
        ...state.link,
        trip: {
          ...state.link.trip,
          position: nextPos,
        },
      },
      signalTick: Date.now(),
    });
    if (wasStale) {
      void syncActiveLink(state.link.id);
    }
  });

  const offRequestStatus = onRealtime('request:status', (payload) => {
    if (state.phase !== 'active' || !state.link?.trip) return;
    if (payload.tripId !== state.link.trip.id) return;
    // La sala trip:{id} es compartida: se filtra estrictamente a nuestra vinculación o solicitud.
    if (payload.linkageId !== undefined && payload.linkageId !== state.link.id) return;
    const knownRequest = state.link.requests.find((item) => item.id === payload.requestId);
    if (payload.linkageId === undefined && !knownRequest) return;

    const nowIso = new Date().toISOString();
    const updatedRequests: StopRequestItem[] = knownRequest
      ? state.link.requests.map((item) =>
          item.id === payload.requestId
            ? {
                ...item,
                status: payload.status,
                closeReason: payload.closeReason ?? item.closeReason,
                stop: payload.stop ?? item.stop,
                closedAt: payload.status === 'CLOSED' ? nowIso : item.closedAt,
              }
            : item,
        )
      : state.link.requests;

    let updatedStops = state.link.stops;
    if (
      payload.status === 'CLOSED' &&
      (payload.closeReason === 'STOP_PASSED' || payload.closeReason === 'UNREGISTERED_PASS') &&
      knownRequest
    ) {
      const targetStop = state.link.stops.find((s) => s.stopId === knownRequest.stopId);
      if (targetStop) {
        updatedStops = state.link.stops.filter((s) => s.stopOrder > targetStop.stopOrder);
      }
    }

    invalidateInFlightSync();
    setState({
      link: {
        ...state.link,
        stops: updatedStops,
        requests: updatedRequests,
      },
      signalTick: Date.now(),
    });
    void syncActiveLink(state.link.id);
  });

  const offTripEnded = onRealtime('trip:ended', (payload) => {
    if (state.phase !== 'active' || !state.link?.trip) return;
    if (payload.tripId !== state.link.trip.id) return;

    const endReason: 'TRIP_FINISHED' | 'TRIP_CANCELLED' =
      payload.status === 'CANCELLED' ? 'TRIP_CANCELLED' : 'TRIP_FINISHED';
    const currentLink = state.link;
    const currentTrip = state.link.trip;
    const latest = currentLink.requests[0] ?? null;
    const closedLatest: StopRequestItem | null = latest
      ? latest.status === 'CLOSED'
        ? latest
        : {
            ...latest,
            status: 'CLOSED',
            closeReason: endReason,
            closedAt: payload.endedAt ?? new Date().toISOString(),
          }
      : null;

    invalidateInFlightSync();
    teardownTripRealtime();
    stopRefreshTimer();
    void clearActiveLinkId();

    setState({
      phase: 'closed',
      linkId: null,
      link: null,
      loadError: null,
      closedSummary: {
        linkId: currentLink.id,
        endReason,
        trip: {
          id: currentTrip.id,
          line: currentTrip.line,
          direction: currentTrip.direction,
          vehicleIdentifier: currentTrip.vehicleIdentifier,
        },
        lineDetail: state.lineDetail,
        latestRequest: closedLatest,
      },
      signalTick: Date.now(),
    });
  });

  realtimeUnsubs = [offPosition, offRequestStatus, offTripEnded];
}

async function ensureTripRoomSubscription(tripId: number): Promise<void> {
  if (mountedConsumers <= 0) return;
  connectRealtime();
  ensureRealtimeListeners();

  if (subscribedTripId !== null && subscribedTripId !== tripId) {
    unsubscribeTrip(subscribedTripId);
    subscribedTripId = null;
  }
  if (subscribedTripId === tripId || subscribingTripId === tripId) {
    return;
  }

  subscribingTripId = tripId;
  try {
    const ok = await subscribeTrip(tripId);
    if (state.phase === 'active' && state.link?.trip?.id === tripId && mountedConsumers > 0) {
      if (ok) {
        subscribedTripId = tripId;
      }
    } else {
      unsubscribeTrip(tripId);
    }
  } finally {
    if (subscribingTripId === tripId) {
      subscribingTripId = null;
    }
  }
}

function syncTimerAndRealtimeLifecycle(): void {
  const activeTripId = state.phase === 'active' ? (state.link?.trip?.id ?? null) : null;

  if (mountedConsumers <= 0 || activeTripId === null) {
    stopRefreshTimer();
    teardownTripRealtime();
    return;
  }

  void ensureTripRoomSubscription(activeTripId);

  const shouldPoll = focusedConsumers > 0 && isAppVisible;
  if (!shouldPoll) {
    stopRefreshTimer();
    return;
  }

  if (refreshInterval === null) {
    refreshInterval = setInterval(() => {
      setState({ signalTick: Date.now() });
      if (state.phase === 'active' && state.link) {
        if (subscribedTripId !== state.link.trip?.id && state.link.trip) {
          void ensureTripRoomSubscription(state.link.trip.id);
        }
        void syncActiveLink(state.link.id);
      }
    }, SIGNAL_AGE_REFRESH_MS);
  }
}

// Resincronización con límite de una petición getLink en vuelo a la vez + contador syncSeq.
export function syncActiveLink(linkId: number): Promise<void> {
  if (inFlightLinkPromise !== null) {
    if (inFlightLinkId === linkId && inFlightSeq === syncSeq) {
      return inFlightLinkPromise;
    }
    pendingResyncLinkId = linkId;
    return inFlightLinkPromise;
  }

  const seq = ++syncSeq;
  const startedAt = Date.now();
  inFlightLinkId = linkId;
  inFlightSeq = seq;

  const run = (async () => {
    try {
      const fetched = await getLink(linkId);
      if (seq !== syncSeq) return;

      if (fetched.status === 'CLOSED' || !fetched.trip) {
        teardownTripRealtime();
        stopRefreshTimer();
        await clearSavedLinkIfCurrent(linkId, seq);
        if (seq !== syncSeq) return;

        if (
          (fetched.endReason === 'TRIP_FINISHED' || fetched.endReason === 'TRIP_CANCELLED') &&
          fetched.trip
        ) {
          const lineDetail =
            getCachedLineDetail(fetched.trip.line.id) ??
            (await fetchLineDetailCached(fetched.trip.line.id));
          if (seq !== syncSeq) return;
          setState({
            phase: 'closed',
            linkId: null,
            link: null,
            lineDetail,
            loadError: null,
            closedSummary: {
              linkId: fetched.id,
              endReason: fetched.endReason,
              trip: {
                id: fetched.trip.id,
                line: fetched.trip.line,
                direction: fetched.trip.direction,
                vehicleIdentifier: fetched.trip.vehicleIdentifier,
              },
              lineDetail,
              latestRequest: fetched.requests[0] ?? null,
            },
            signalTick: Date.now(),
          });
        } else {
          setState({
            phase: 'idle',
            linkId: null,
            link: null,
            lineDetail: null,
            loadError: null,
            closedSummary: null,
            signalTick: Date.now(),
          });
        }
        return;
      }

      const prevPos = state.link?.id === fetched.id ? (state.link.trip?.position ?? null) : null;
      const mergedLink: LinkState = {
        ...fetched,
        trip: {
          ...fetched.trip,
          position: mergeTripPosition(fetched.trip.position, prevPos, startedAt),
        },
      };
      const cachedLine = getCachedLineDetail(fetched.trip.line.id);

      setState({
        phase: 'active',
        linkId: fetched.id,
        link: mergedLink,
        lineDetail:
          cachedLine ?? (state.lineDetail?.id === fetched.trip.line.id ? state.lineDetail : null),
        loadError: null,
        closedSummary: null,
        signalTick: Date.now(),
      });

      void ensureLineForActive(fetched.trip.line.id);
      syncTimerAndRealtimeLifecycle();
    } catch (error) {
      if (seq !== syncSeq) return;
      if (error instanceof ApiError && error.status === 404) {
        teardownTripRealtime();
        stopRefreshTimer();
        await clearSavedLinkIfCurrent(linkId, seq);
        if (seq !== syncSeq) return;
        setState({
          phase: 'idle',
          linkId: null,
          link: null,
          lineDetail: null,
          loadError: null,
          closedSummary: null,
          signalTick: Date.now(),
        });
        return;
      }
      if (state.phase !== 'active') {
        setState({
          phase: 'error',
          linkId,
          loadError: {
            title: 'No pudimos cargar tu viaje.',
            message: 'Revisa tu conexión a internet e inténtalo de nuevo.',
          },
        });
      }
    }
  })().finally(() => {
    if (inFlightLinkPromise === run) {
      inFlightLinkPromise = null;
      inFlightLinkId = null;
    }
    const nextLinkId = pendingResyncLinkId;
    pendingResyncLinkId = null;
    if (nextLinkId !== null) {
      void syncActiveLink(nextLinkId);
    }
  });

  inFlightLinkPromise = run;
  return run;
}

async function bootSessionActiveTrip(sessionKey: string | null): Promise<void> {
  if (sessionKey === currentSessionKey) return;
  currentSessionKey = sessionKey;
  invalidateInFlightSync();
  teardownTripRealtime();
  stopRefreshTimer();

  if (!sessionKey) {
    setState({
      phase: 'idle',
      linkId: null,
      link: null,
      lineDetail: null,
      loadError: null,
      closedSummary: null,
      signalTick: Date.now(),
    });
    return;
  }

  const bootSeq = syncSeq;
  setState({
    phase: 'loading',
    linkId: null,
    link: null,
    lineDetail: null,
    loadError: null,
    closedSummary: null,
    signalTick: Date.now(),
  });

  const savedId = await readActiveLinkId();
  if (bootSeq !== syncSeq || currentSessionKey !== sessionKey) return;

  if (!savedId) {
    setState({
      phase: 'idle',
      linkId: null,
      link: null,
      lineDetail: null,
      loadError: null,
      closedSummary: null,
      signalTick: Date.now(),
    });
    return;
  }

  setState({ linkId: savedId });
  await syncActiveLink(savedId);
}

export async function activateLinkedTrip(created: CreateLinkResponse): Promise<void> {
  invalidateInFlightSync();
  // Una vinculación nueva siempre vuelve a pedir trip:subscribe: al cerrar la anterior el
  // servidor sacó al socket de la sala, aunque sea el mismo viaje.
  teardownTripRealtime();
  await saveActiveLinkId(created.linkage.id);

  const cachedLine = getCachedLineDetail(created.trip.line.id);
  const seeded: LinkState = {
    id: created.linkage.id,
    status: 'ACTIVE',
    endReason: null,
    linkedAt: created.linkage.linkedAt,
    unlinkedAt: null,
    trip: {
      ...created.trip,
      position: null,
    },
    stops: created.stops,
    requests: [],
  };

  setState({
    phase: 'active',
    linkId: created.linkage.id,
    link: seeded,
    lineDetail: cachedLine,
    loadError: null,
    closedSummary: null,
    signalTick: Date.now(),
  });

  void ensureLineForActive(created.trip.line.id);
  syncTimerAndRealtimeLifecycle();
  void syncActiveLink(created.linkage.id);
}

export function applyCreatedStopRequest(request: StopRequestItem): void {
  if (state.phase !== 'active' || !state.link) return;
  invalidateInFlightSync();
  const others = state.link.requests.filter((item) => item.id !== request.id);
  setState({
    link: {
      ...state.link,
      requests: [request, ...others],
    },
    signalTick: Date.now(),
  });
  void syncActiveLink(state.link.id);
}

export function applyCancelledStopRequest(request: StopRequestItem): void {
  if (state.phase !== 'active' || !state.link) return;
  invalidateInFlightSync();
  const exists = state.link.requests.some((item) => item.id === request.id);
  const nextRequests = exists
    ? state.link.requests.map((item) => (item.id === request.id ? request : item))
    : [request, ...state.link.requests];
  setState({
    link: {
      ...state.link,
      requests: nextRequests,
    },
    signalTick: Date.now(),
  });
  void syncActiveLink(state.link.id);
}

async function closeLinkage(linkId: number): Promise<void> {
  try {
    await unlink(linkId);
  } catch (error) {
    const alreadyClosed =
      error instanceof ApiError &&
      (error.status === 404 || error.code === 'LINKAGE_CLOSED' || error.code === 'LINKAGE_NOT_FOUND');
    if (!alreadyClosed) {
      throw error;
    }
  }
}

export async function unlinkActiveTrip(): Promise<void> {
  const linkId = state.link?.id ?? state.linkId;
  if (linkId) {
    await closeLinkage(linkId);
  }
  await resetAfterUnlink();
}

// Cierra la vinculación que el servidor informó en un 409 ALREADY_LINKED, aunque el
// almacén no la tenga cargada, y deja el almacén sin viaje.
export async function unlinkConflictingLink(linkId: number): Promise<void> {
  await closeLinkage(linkId);
  await resetAfterUnlink();
}

// El pasajero volvió a escanear el bus en que ya va: se retoma esa vinculación.
export async function adoptExistingLink(linkId: number): Promise<void> {
  invalidateInFlightSync();
  await saveActiveLinkId(linkId);
  setState({ phase: 'loading', linkId, link: null, loadError: null, closedSummary: null });
  await syncActiveLink(linkId);
}

export function getActiveTripId(): number | null {
  return state.phase === 'active' ? (state.link?.trip?.id ?? null) : null;
}

export function getActiveTripSnapshot(): ActiveTripSnapshot {
  return state;
}

async function resetAfterUnlink(): Promise<void> {
  invalidateInFlightSync();
  teardownTripRealtime();
  stopRefreshTimer();
  await clearActiveLinkId();

  setState({
    phase: 'idle',
    linkId: null,
    link: null,
    lineDetail: null,
    loadError: null,
    closedSummary: null,
    signalTick: Date.now(),
  });
}

export function dismissClosedTrip(): void {
  if (state.phase !== 'closed') return;
  setState({
    phase: 'idle',
    closedSummary: null,
  });
}

export function reloadActiveTrip(): void {
  const targetId = state.link?.id ?? state.linkId;
  setState({ signalTick: Date.now() });
  if (targetId) {
    if (state.phase === 'error') {
      setState({ phase: 'loading', loadError: null });
    }
    void syncActiveLink(targetId);
    return;
  }
  void readActiveLinkId().then((savedId) => {
    if (savedId) {
      setState({ phase: 'loading', linkId: savedId, loadError: null });
      void syncActiveLink(savedId);
    }
  });
}

function attachGlobalVisibilityListeners(): void {
  if (appVisibilityCleanup) return;

  const handleForeground = () => {
    isAppVisible = true;
    setState({ signalTick: Date.now() });
    syncTimerAndRealtimeLifecycle();
    if (state.phase === 'error' && state.linkId) {
      reloadActiveTrip();
      return;
    }
    if (focusedConsumers > 0 && state.phase === 'active' && state.link) {
      connectRealtime();
      if (state.link.trip) {
        void ensureTripRoomSubscription(state.link.trip.id);
      }
      void syncActiveLink(state.link.id);
    }
  };

  const handleBackground = () => {
    isAppVisible = false;
    syncTimerAndRealtimeLifecycle();
  };

  if (Platform.OS === 'web' && typeof document !== 'undefined' && typeof window !== 'undefined') {
    isAppVisible = document.visibilityState !== 'hidden';
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') handleBackground();
      else handleForeground();
    };
    const onOnline = () => {
      if (document.visibilityState !== 'hidden') handleForeground();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    appVisibilityCleanup = () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
    return;
  }

  isAppVisible = AppState.currentState !== 'background';
  const sub = AppState.addEventListener('change', (nextState) => {
    if (nextState === 'active') handleForeground();
    else if (nextState === 'background') handleBackground();
  });
  appVisibilityCleanup = () => sub.remove();
}

function detachGlobalVisibilityListenersIfIdle(): void {
  if (mountedConsumers > 0) return;
  appVisibilityCleanup?.();
  appVisibilityCleanup = null;
}

export function useActiveTrip() {
  const { status, user, guest } = useSession();
  const focused = useIsFocused();
  const snapshot = useSyncExternalStore(subscribeStore, getSnapshot, getSnapshot);

  const sessionKey =
    status === 'user'
      ? `user:${user?.id ?? 'current'}`
      : status === 'guest'
        ? `guest:${guest?.guestSessionId ?? 'current'}`
        : null;

  useEffect(() => {
    if (status === 'restoring') return;
    void bootSessionActiveTrip(sessionKey);
  }, [status, sessionKey]);

  useEffect(() => {
    mountedConsumers += 1;
    attachGlobalVisibilityListeners();
    syncTimerAndRealtimeLifecycle();
    return () => {
      mountedConsumers = Math.max(0, mountedConsumers - 1);
      syncTimerAndRealtimeLifecycle();
      detachGlobalVisibilityListenersIfIdle();
    };
  }, []);

  useEffect(() => {
    if (!focused) return;
    focusedConsumers += 1;
    setState({ signalTick: Date.now() });
    syncTimerAndRealtimeLifecycle();
    if (state.phase === 'error' && state.linkId) {
      reloadActiveTrip();
    } else if (state.phase === 'active' && state.link) {
      connectRealtime();
      if (state.link.trip) {
        void ensureTripRoomSubscription(state.link.trip.id);
      }
      void syncActiveLink(state.link.id);
    }
    return () => {
      focusedConsumers = Math.max(0, focusedConsumers - 1);
      syncTimerAndRealtimeLifecycle();
    };
  }, [focused]);

  // Al cambiar de sesión, el almacén conserva el viaje anterior hasta que corre el efecto:
  // mientras tanto se muestra sin viaje.
  const visible = sessionKey === currentSessionKey ? snapshot : IDLE_SNAPSHOT;

  return {
    ...visible,
    reload: reloadActiveTrip,
    unlink: unlinkActiveTrip,
    dismissClosed: dismissClosedTrip,
  };
}
