import { AppState, Platform } from 'react-native';

import { SIGNAL_AGE_REFRESH_MS } from '@/components/passenger/stopRequestCopy';
import { clearActiveLinkId, type LinkTripPosition } from '@/services/linksService';
import {
  connectRealtime,
  onRealtime,
  subscribeTrip,
  unsubscribeTrip,
} from '@/services/realtime';

import { applyRequestStatus, buildClosedSummary, closeLatestRequest } from './tripReducers';
import type { ActiveTripSnapshot, ClosedTripSummary } from './types';

interface ActiveTripStore {
  getActiveTripSnapshot: () => ActiveTripSnapshot;
  setState: (patch: Partial<ActiveTripSnapshot>) => void;
  syncActiveLink: (linkId: number) => Promise<void>;
  reloadActiveTrip: () => void;
  invalidateInFlightSync: () => void;
}

let store!: ActiveTripStore;

export function bindStore(access: ActiveTripStore): void {
  store = access;
}

let mountedConsumers = 0;
let focusedConsumers = 0;
let subscribedTripId: number | null = null;
let subscribingTripId: number | null = null;
let realtimeUnsubs: (() => void)[] = [];
let refreshInterval: ReturnType<typeof setInterval> | null = null;
let appVisibilityCleanup: (() => void) | null = null;
let isAppVisible = true;

export function teardownTripRealtime(): void {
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

export function stopRefreshTimer(): void {
  if (refreshInterval !== null) {
    clearInterval(refreshInterval);
    refreshInterval = null;
  }
}

function ensureRealtimeListeners(): void {
  if (realtimeUnsubs.length > 0) return;

  const offPosition = onRealtime('vehicle:position', (payload) => {
    const state = store.getActiveTripSnapshot();
    if (state.phase !== 'active' || !state.link?.trip) return;
    if (payload.tripId !== state.link.trip.id) return;

    const wasStale = state.link.trip.position?.stale === true;
    const nextPos: LinkTripPosition = {
      latitude: payload.latitude,
      longitude: payload.longitude,
      at: payload.at,
      stale: false,
    };
    store.setState({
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
      void store.syncActiveLink(state.link.id);
    }
  });

  const offRequestStatus = onRealtime('request:status', (payload) => {
    const state = store.getActiveTripSnapshot();
    if (state.phase !== 'active' || !state.link?.trip) return;
    if (payload.tripId !== state.link.trip.id) return;
    // La sala trip:{id} es compartida: se filtra estrictamente a nuestra vinculación o solicitud.
    if (payload.linkageId !== undefined && payload.linkageId !== state.link.id) return;
    const knownRequest = state.link.requests.find((item) => item.id === payload.requestId);
    if (payload.linkageId === undefined && !knownRequest) return;

    const updated = applyRequestStatus(state.link, payload, knownRequest);

    store.invalidateInFlightSync();
    store.setState({
      link: {
        ...state.link,
        stops: updated.stops,
        requests: updated.requests,
      },
      signalTick: Date.now(),
    });
    void store.syncActiveLink(state.link.id);
  });

  const offTripEnded = onRealtime('trip:ended', (payload) => {
    const state = store.getActiveTripSnapshot();
    if (state.phase !== 'active' || !state.link?.trip) return;
    if (payload.tripId !== state.link.trip.id) return;

    const endReason: ClosedTripSummary['endReason'] =
      payload.status === 'CANCELLED' ? 'TRIP_CANCELLED' : 'TRIP_FINISHED';
    const closedLatest = closeLatestRequest(
      state.link.requests[0] ?? null,
      endReason,
      payload.endedAt,
    );

    store.invalidateInFlightSync();
    teardownTripRealtime();
    stopRefreshTimer();
    void clearActiveLinkId();

    store.setState({
      phase: 'closed',
      linkId: null,
      link: null,
      loadError: null,
      closedSummary: buildClosedSummary(
        state.link.id,
        endReason,
        state.link.trip,
        state.lineDetail,
        closedLatest,
      ),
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
    const state = store.getActiveTripSnapshot();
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

export function syncTimerAndRealtimeLifecycle(): void {
  const state = store.getActiveTripSnapshot();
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
      store.setState({ signalTick: Date.now() });
      const current = store.getActiveTripSnapshot();
      if (current.phase === 'active' && current.link) {
        if (subscribedTripId !== current.link.trip?.id && current.link.trip) {
          void ensureTripRoomSubscription(current.link.trip.id);
        }
        void store.syncActiveLink(current.link.id);
      }
    }, SIGNAL_AGE_REFRESH_MS);
  }
}

// Al volver al primer plano o al enfocar una pantalla consumidora.
function resumeActiveTrip(): void {
  store.setState({ signalTick: Date.now() });
  syncTimerAndRealtimeLifecycle();
  const state = store.getActiveTripSnapshot();
  if (state.phase === 'error' && state.linkId) {
    store.reloadActiveTrip();
    return;
  }
  if (focusedConsumers > 0 && state.phase === 'active' && state.link) {
    connectRealtime();
    if (state.link.trip) {
      void ensureTripRoomSubscription(state.link.trip.id);
    }
    void store.syncActiveLink(state.link.id);
  }
}

function attachGlobalVisibilityListeners(): void {
  if (appVisibilityCleanup) return;

  const handleForeground = () => {
    isAppVisible = true;
    resumeActiveTrip();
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

export function mountConsumer(): () => void {
  mountedConsumers += 1;
  attachGlobalVisibilityListeners();
  syncTimerAndRealtimeLifecycle();
  return () => {
    mountedConsumers = Math.max(0, mountedConsumers - 1);
    syncTimerAndRealtimeLifecycle();
    detachGlobalVisibilityListenersIfIdle();
  };
}

export function focusConsumer(): () => void {
  focusedConsumers += 1;
  resumeActiveTrip();
  return () => {
    focusedConsumers = Math.max(0, focusedConsumers - 1);
    syncTimerAndRealtimeLifecycle();
  };
}
