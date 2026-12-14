import type { RequestStatusEvent, StopRequestedEvent } from '@/services/realtime';

export interface StopAlert {
  requestId: number;
  status: 'SENT' | 'NEXT';
  stop: { code: string; name: string };
}

export interface StopToAnnounce {
  code: string;
  name: string;
  requests: number;
  next: boolean;
}

// NEXT nunca vuelve a SENT: un evento repetido o atrasado no baja la solicitud.
const merge = (current: StopAlert['status'], incoming: StopAlert['status']) =>
  current === 'NEXT' ? 'NEXT' : incoming;

export function applyStopRequested(list: StopAlert[], event: StopRequestedEvent): StopAlert[] {
  const existing = list.find((a) => a.requestId === event.requestId);
  if (!existing) {
    return [
      ...list,
      {
        requestId: event.requestId,
        status: event.status,
        stop: { code: event.stop.code, name: event.stop.name },
      },
    ];
  }
  const status = merge(existing.status, event.status);
  if (status === existing.status) return list;
  return list.map((a) => (a.requestId === event.requestId ? { ...a, status } : a));
}

export function applyRequestStatus(list: StopAlert[], event: RequestStatusEvent): StopAlert[] {
  const existing = list.find((a) => a.requestId === event.requestId);
  if (event.status === 'CLOSED') {
    return existing ? list.filter((a) => a.requestId !== event.requestId) : list;
  }
  if (existing) {
    if (existing.status === 'NEXT') return list;
    return list.map((a) => (a.requestId === event.requestId ? { ...a, status: 'NEXT' } : a));
  }
  // Solicitud anterior a la suscripción: se puede mostrar solo si el evento trae el paradero.
  if (!event.stop) return list;
  return [...list, { requestId: event.requestId, status: 'NEXT', stop: event.stop }];
}

// Varias solicitudes al mismo paradero se anuncian una sola vez, en orden de llegada.
export function stopsToAnnounce(list: StopAlert[]): StopToAnnounce[] {
  const byCode = new Map<string, StopToAnnounce>();
  for (const alert of list) {
    const current = byCode.get(alert.stop.code);
    if (current) {
      current.requests += 1;
      current.next = current.next || alert.status === 'NEXT';
    } else {
      byCode.set(alert.stop.code, {
        code: alert.stop.code,
        name: alert.stop.name,
        requests: 1,
        next: alert.status === 'NEXT',
      });
    }
  }
  return Array.from(byCode.values());
}

export function shouldChime(prev: StopToAnnounce[], next: StopToAnnounce[]): boolean {
  if (next.length === 0) return false;
  const prevRequests = new Map<string, number>();
  for (const stop of prev) {
    prevRequests.set(stop.code, stop.requests);
  }
  for (const stop of next) {
    const prior = prevRequests.get(stop.code);
    if (prior === undefined || stop.requests > prior) return true;
  }
  return false;
}
