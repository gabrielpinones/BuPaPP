import { useCallback, useEffect, useState } from 'react';

import { LIVE_REFRESH_MS } from '@/components/network/use-line-live';
import { getLiveTrip, type LiveTripDetail } from '@/services/admin';
import { ApiError } from '@/services/api';
import { onRealtime } from '@/services/realtime';

interface State {
  data: LiveTripDetail | null;
  error: string | null;
  ended: boolean;
}

const EMPTY: State = { data: null, error: null, ended: false };

/**
 * Detalle de un viaje en curso (ADM-04): carga inicial, respaldo cada 30 s sin superponer
 * consultas y posición por socket sin pedirla al backend. Un viaje terminado deja de recargarse.
 */
export function useLiveTrip(tripId: number | null): {
  data: LiveTripDetail | null;
  error: string | null;
  ended: boolean;
  reload: () => void;
} {
  const [trackedTripId, setTrackedTripId] = useState(tripId);
  const [state, setState] = useState<State>(EMPTY);
  const [reloadKey, setReloadKey] = useState(0);

  if (trackedTripId !== tripId) {
    setTrackedTripId(tripId);
    setState(EMPTY);
  }

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    if (tripId === null) return;
    let active = true;
    let inFlight = false;
    let finished = false;
    let socketAt = 0;
    let socketPosition: Pick<LiveTripDetail, 'latitude' | 'longitude' | 'at'> | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;

    const finish = () => {
      finished = true;
      if (timer !== null) clearInterval(timer);
      timer = null;
      setState((prev) => ({ ...prev, error: null, ended: true }));
    };

    async function refresh() {
      if (inFlight || finished) return;
      inFlight = true;
      const startedAt = Date.now();
      try {
        const detail = await getLiveTrip(tripId as number);
        if (!active || finished) return;
        // Una posición de socket recibida durante la consulta es más nueva que la respuesta.
        const merged =
          socketPosition && socketAt >= startedAt ? { ...detail, ...socketPosition, stale: false, signalLost: false } : detail;
        setState({ data: merged, error: null, ended: false });
      } catch (caught) {
        if (!active || finished) return;
        if (caught instanceof ApiError && caught.status === 409 && caught.code === 'TRIP_NOT_IN_PROGRESS') {
          finish();
        } else {
          setState((prev) => ({
            ...prev,
            error: caught instanceof ApiError ? caught.message : 'No se pudo cargar el viaje.',
          }));
        }
      } finally {
        inFlight = false;
      }
    }

    const offPosition = onRealtime('vehicle:position', (payload) => {
      if (!active || finished || payload.tripId !== tripId) return;
      socketAt = Date.now();
      socketPosition = { latitude: payload.latitude, longitude: payload.longitude, at: payload.at };
      setState((prev) =>
        prev.data ? { ...prev, data: { ...prev.data, ...socketPosition, stale: false, signalLost: false } } : prev,
      );
    });

    const offEnded = onRealtime('trip:ended', (payload) => {
      if (!active || payload.tripId !== tripId) return;
      finish();
    });

    void refresh();
    timer = setInterval(() => void refresh(), LIVE_REFRESH_MS);

    return () => {
      active = false;
      if (timer !== null) clearInterval(timer);
      offPosition();
      offEnded();
    };
  }, [tripId, reloadKey]);

  return { ...state, reload };
}
