import type { LinkState, LinkTripSummary, StopRequestItem } from '@/services/linksService';
import type { LineDetail } from '@/services/networkService';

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
