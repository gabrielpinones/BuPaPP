import { useEffect, useMemo, useState } from 'react';

import { onRealtime, onRealtimeReconnect, subscribeTrip, unsubscribeTrip } from '@/services/realtime';

import {
  applyRequestStatus,
  applyStopRequested,
  stopsToAnnounce,
  type StopAlert,
  type StopToAnnounce,
} from './stopAlerts';

/** Paraderos con solicitudes del viaje, por tiempo real. No incluye solicitudes previas a la suscripción. */
export function useTripStopAlerts(tripId: number | null): {
  stops: StopToAnnounce[];
  // null mientras el servidor no confirma la suscripción.
  subscribed: boolean | null;
} {
  const [trackedTripId, setTrackedTripId] = useState(tripId);
  const [alerts, setAlerts] = useState<StopAlert[]>([]);
  const [subscribed, setSubscribed] = useState<boolean | null>(null);

  // Al cambiar de viaje se descarta lo del anterior en el mismo render.
  if (trackedTripId !== tripId) {
    setTrackedTripId(tripId);
    setAlerts([]);
    setSubscribed(null);
  }

  useEffect(() => {
    if (tripId === null) return;
    let active = true;

    const offRequested = onRealtime('stop:requested', (payload) => {
      if (!active || payload.tripId !== tripId) return;
      setAlerts((prev) => applyStopRequested(prev, payload));
    });
    const offStatus = onRealtime('request:status', (payload) => {
      if (!active || payload.tripId !== tripId) return;
      setAlerts((prev) => applyRequestStatus(prev, payload));
    });

    // Al reconectar el socket ya volvió a la sala, pero los cierres del corte se perdieron:
    // se descarta lo mostrado para no dejar paraderos pegados.
    const offReconnect = onRealtimeReconnect(() => {
      if (!active) return;
      setAlerts([]);
      setSubscribed(true);
    });

    void subscribeTrip(tripId).then((ok) => {
      if (active) setSubscribed((prev) => prev || ok);
    });

    return () => {
      active = false;
      offRequested();
      offStatus();
      offReconnect();
      unsubscribeTrip(tripId);
    };
  }, [tripId]);

  const stops = useMemo(() => stopsToAnnounce(alerts), [alerts]);
  return { stops, subscribed };
}
