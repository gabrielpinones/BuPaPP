import type {
  LinkState,
  LinkTripPosition,
  LinkTripSummary,
  StopRequestItem,
} from '@/services/linksService';
import type { LineDetail } from '@/services/networkService';
import type { RequestStatusEvent } from '@/services/realtime';

import type { ActiveTripSnapshot, ClosedTripSummary } from './types';

export const IDLE_PATCH: Omit<ActiveTripSnapshot, 'signalTick'> = {
  phase: 'idle',
  linkId: null,
  link: null,
  lineDetail: null,
  loadError: null,
  closedSummary: null,
};

export const IDLE_SNAPSHOT: ActiveTripSnapshot = { ...IDLE_PATCH, signalTick: 0 };

export function parseTimestamp(at: string | null | undefined): number {
  if (!at) return 0;
  const ms = Date.parse(at);
  return Number.isNaN(ms) ? 0 : ms;
}

export function mergeTripPosition(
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

export function applyRequestStatus(
  link: LinkState,
  payload: RequestStatusEvent,
  knownRequest: StopRequestItem | undefined,
): Pick<LinkState, 'stops' | 'requests'> {
  const nowIso = new Date().toISOString();
  const requests: StopRequestItem[] = knownRequest
    ? link.requests.map((item) =>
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
    : link.requests;

  let stops = link.stops;
  if (
    payload.status === 'CLOSED' &&
    (payload.closeReason === 'STOP_PASSED' || payload.closeReason === 'UNREGISTERED_PASS') &&
    knownRequest
  ) {
    const targetStop = link.stops.find((s) => s.stopId === knownRequest.stopId);
    if (targetStop) {
      stops = link.stops.filter((s) => s.stopOrder > targetStop.stopOrder);
    }
  }

  return { stops, requests };
}

export function closeLatestRequest(
  latest: StopRequestItem | null,
  endReason: ClosedTripSummary['endReason'],
  endedAt: string | null,
): StopRequestItem | null {
  if (!latest || latest.status === 'CLOSED') return latest;
  return {
    ...latest,
    status: 'CLOSED',
    closeReason: endReason,
    closedAt: endedAt ?? new Date().toISOString(),
  };
}

export function buildClosedSummary(
  linkId: number,
  endReason: ClosedTripSummary['endReason'],
  trip: LinkTripSummary,
  lineDetail: LineDetail | null,
  latestRequest: StopRequestItem | null,
): ClosedTripSummary {
  return {
    linkId,
    endReason,
    trip: {
      id: trip.id,
      line: trip.line,
      direction: trip.direction,
      vehicleIdentifier: trip.vehicleIdentifier,
    },
    lineDetail,
    latestRequest,
  };
}
