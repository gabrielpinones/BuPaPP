import { stopRequestCopy, type StopRequestNotice } from '@/components/passenger/stopRequestCopy';
import type { LinkState, StopRequestItem } from '@/services/linksService';

// Aviso de una acción del pasajero, atado a la solicitud tal como estaba al mostrarlo.
export interface ActionNotice {
  notice: StopRequestNotice;
  requestKey: string;
}

// Las solicitudes vienen de la más nueva a la más antigua. La última cerrada solo
// importa si no hay una abierta.
export function pickStopRequests(requests: StopRequestItem[]): {
  open: StopRequestItem | null;
  latestClosed: StopRequestItem | null;
} {
  const open = requests.find((item) => item.status !== 'CLOSED') ?? null;
  const latestClosed = open ? null : (requests.find((item) => item.status === 'CLOSED') ?? null);
  return { open, latestClosed };
}

export function requestKeyOf(link: LinkState | null): string {
  const open = link ? pickStopRequests(link.requests).open : null;
  return open ? `${open.id}:${open.status}` : 'none';
}

// Prioridad: aviso de la última acción (si la solicitud no cambió) > solicitud abierta >
// última cerrada que el pasajero no descartó.
export function pickStatusNotice(
  link: LinkState,
  actionNotice: ActionNotice | null,
  dismissedClosedId: number | null,
): StopRequestNotice | null {
  if (actionNotice && actionNotice.requestKey === requestKeyOf(link)) {
    return actionNotice.notice;
  }

  const { open, latestClosed } = pickStopRequests(link.requests);
  if (open) {
    const stopName =
      open.stop?.name ??
      link.stops.find((s) => s.stopId === open.stopId)?.name ??
      'tu parada';
    return open.status === 'NEXT' ? stopRequestCopy.next(stopName) : stopRequestCopy.sent(stopName);
  }

  if (latestClosed && latestClosed.id !== dismissedClosedId) {
    const stopName = latestClosed.stop?.name ?? 'tu parada';
    if (
      latestClosed.closeReason === 'STOP_PASSED' ||
      latestClosed.closeReason === 'UNREGISTERED_PASS'
    ) {
      return stopRequestCopy.passed(stopName);
    }
    if (latestClosed.closeReason === 'CANCELLED_BY_PASSENGER') {
      return stopRequestCopy.cancelled();
    }
  }
  return null;
}
