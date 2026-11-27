import type { BannerVariant } from '@/components/ui';
import type { StopRequestCloseReason } from '@/services/realtime';

// Los 6 textos de la solicitud de parada que aprobó el cliente (2026-11-27). Las
// pantallas los toman de aquí y no escriben los suyos. Cada texto se parte en título
// y mensaje para el Banner; juntos dicen exactamente la frase aprobada.
export interface StopRequestNotice {
  variant: BannerVariant;
  title: string;
  message?: string;
}

// La edad de la última posición se recalcula con esta frecuencia.
export const SIGNAL_AGE_REFRESH_MS = 30_000;

export const stopRequestCopy = {
  sent: (stopName: string): StopRequestNotice => ({
    variant: 'success',
    title: `Solicitud enviada para ${stopName}.`,
    message: 'Te avisaremos antes de llegar.',
  }),
  next: (stopName: string): StopRequestNotice => ({
    variant: 'next',
    title: 'Tu parada es la próxima.',
    message: `Prepárate para bajar en ${stopName}.`,
  }),
  passed: (stopName: string): StopRequestNotice => ({
    variant: 'success',
    title: `Solicitud cerrada: el bus pasó por ${stopName}.`,
  }),
  cancelled: (): StopRequestNotice => ({
    variant: 'success',
    title: 'Cancelaste tu solicitud de parada.',
  }),
  // 409 TOO_CLOSE_TO_STOP: el bus está a menos de 150 m del paradero.
  tooClose: (stopName: string): StopRequestNotice => ({
    variant: 'error',
    title: `El bus ya está cerca de ${stopName}.`,
    message: 'Usa el timbre para pedir la parada.',
  }),
  // `lastPositionAt` es el campo `at` de la última posición del bus.
  stale: (lastPositionAt: string | Date, now: number = Date.now()): StopRequestNotice => ({
    variant: 'stale',
    title: 'Ubicación desactualizada.',
    message: `No hay señal del bus hace ${formatSignalAge(now - new Date(lastPositionAt).getTime())}.`,
  }),
};

// Historial de viajes (maqueta aprobada). Dice si el bus pasó por la parada solicitada;
// nunca dice que el pasajero se bajó (respuesta del CEO, 2026-11-27).
export const historyCopy = {
  noRequest: 'Sin solicitud de parada',
  requested: (stopName: string) => `Parada solicitada: ${stopName}`,
  // Solicitud todavía abierta (el viaje sigue en curso).
  open: { SENT: 'Enviada', NEXT: 'Próxima' } as const,
  closed: (reason: StopRequestCloseReason, stopName: string): string => {
    switch (reason) {
      case 'STOP_PASSED':
      case 'UNREGISTERED_PASS':
        return `Cerrada: el bus pasó por ${stopName}`;
      case 'TRIP_FINISHED':
        return 'Cerrada: el bus terminó su recorrido';
      case 'TRIP_CANCELLED':
        return 'Cerrada: el viaje se canceló';
      case 'CANCELLED_BY_PASSENGER':
        return 'Cerrada: cancelaste la solicitud';
      case 'UNLINKED':
        return 'Cerrada: te desvinculaste del bus';
    }
  },
};

// «menos de 1 min», «N min» hasta los 59 minutos y «N h M min» desde la primera hora.
export function formatSignalAge(elapsedMs: number): string {
  const minutes = Math.floor(Math.max(0, elapsedMs) / 60_000);
  if (minutes < 1) return 'menos de 1 min';
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
