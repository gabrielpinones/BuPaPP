import { ApiError } from '@/services/api';
import {
  clearActiveLinkId,
  getLink,
  readActiveLinkId,
  saveActiveLinkId,
  unlink,
  type CreateLinkResponse,
  type LinkState,
  type StopRequestItem,
} from '@/services/linksService';

import { fetchLineDetailCached, getCachedLineDetail } from './lineDetailCache';
import {
  bindStore,
  stopRefreshTimer,
  syncTimerAndRealtimeLifecycle,
  teardownTripRealtime,
} from './lifecycle';
import { buildClosedSummary, IDLE_PATCH, mergeTripPosition } from './tripReducers';
import type { ActiveTripSnapshot } from './types';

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

const storeListeners = new Set<() => void>();
let currentSessionKey: string | null = null;
let syncSeq = 0;
let inFlightLinkPromise: Promise<void> | null = null;
let inFlightLinkId: number | null = null;
let inFlightSeq = 0;
// Vinculación a resincronizar cuando termine la getLink en vuelo cuya respuesta ya no vale.
let pendingResyncLinkId: number | null = null;

function emitChange(): void {
  for (const listener of [...storeListeners]) {
    listener();
  }
}

function setState(patch: Partial<ActiveTripSnapshot>): void {
  state = { ...state, ...patch };
  emitChange();
}

export function subscribeStore(listener: () => void): () => void {
  storeListeners.add(listener);
  return () => {
    storeListeners.delete(listener);
  };
}

export function getCurrentSessionKey(): string | null {
  return currentSessionKey;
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

async function ensureLineForActive(lineId: number): Promise<void> {
  const detail = await fetchLineDetailCached(lineId);
  if (detail && state.link?.trip?.line.id === lineId) {
    setState({ lineDetail: detail });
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

        // El resumen de un viaje terminado conserva el id guardado: sobrevive a una recarga
        // hasta que la persona lo cierra (dismissClosedTrip) o se vincula a otro viaje.
        const endReason =
          fetched.endReason === 'TRIP_FINISHED' || fetched.endReason === 'TRIP_CANCELLED'
            ? fetched.endReason
            : null;
        const summaryTrip = endReason ? fetched.trip : null;
        if (!summaryTrip) {
          await clearSavedLinkIfCurrent(linkId, seq);
          if (seq !== syncSeq) return;
        }

        if (summaryTrip && endReason) {
          const lineDetail =
            getCachedLineDetail(summaryTrip.line.id) ??
            (await fetchLineDetailCached(summaryTrip.line.id));
          if (seq !== syncSeq) return;
          setState({
            phase: 'closed',
            linkId: null,
            link: null,
            lineDetail,
            loadError: null,
            closedSummary: buildClosedSummary(
              fetched.id,
              endReason,
              summaryTrip,
              lineDetail,
              fetched.requests[0] ?? null,
            ),
            signalTick: Date.now(),
          });
        } else {
          setState({ ...IDLE_PATCH, signalTick: Date.now() });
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
        setState({ ...IDLE_PATCH, signalTick: Date.now() });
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

export async function bootSessionActiveTrip(sessionKey: string | null): Promise<void> {
  if (sessionKey === currentSessionKey) return;
  currentSessionKey = sessionKey;
  invalidateInFlightSync();
  teardownTripRealtime();
  stopRefreshTimer();

  if (!sessionKey) {
    setState({ ...IDLE_PATCH, signalTick: Date.now() });
    return;
  }

  const bootSeq = syncSeq;
  setState({ ...IDLE_PATCH, phase: 'loading', signalTick: Date.now() });

  const savedId = await readActiveLinkId();
  if (bootSeq !== syncSeq || currentSessionKey !== sessionKey) return;

  if (!savedId) {
    setState({ ...IDLE_PATCH, signalTick: Date.now() });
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

  setState({ ...IDLE_PATCH, signalTick: Date.now() });
}

export function dismissClosedTrip(): void {
  if (state.phase !== 'closed') return;
  if (state.closedSummary) void clearSavedLinkIfCurrent(state.closedSummary.linkId, syncSeq);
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

// lifecycle.ts no importa este módulo (evita el ciclo store↔lifecycle): recibe aquí, al
// cargarse el almacén, el acceso que necesitan sus listeners y su timer.
bindStore({
  getActiveTripSnapshot,
  setState,
  syncActiveLink,
  reloadActiveTrip,
  invalidateInFlightSync,
});
