import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';

import { getLineLive } from '@/services/liveService';
import type { RouteDirection } from '@/services/networkService';
import { onRealtime, subscribeLine, unsubscribeLine } from '@/services/realtime';

export const LIVE_REFRESH_MS = 30 * 1000;
const STALE_VEHICLE_TTL_MS = 10 * 60 * 1000;

export interface LiveBus {
  tripId: number;
  direction: RouteDirection | null;
  vehicleIdentifier: string;
  latitude: number;
  longitude: number;
  updatedAt: number;
  /** Sin señal: lo calcula el backend; una posición fresca por tiempo real lo apaga. */
  stale: boolean;
}

function parseMs(at: string | null | undefined): number {
  const parsed = at ? Date.parse(at) : NaN;
  return Number.isNaN(parsed) ? Date.now() : parsed;
}

/**
 * Buses en vivo de una línea. Mientras la pantalla está enfocada: carga inicial, tiempo real y
 * una nueva consulta cada 30 s (el backend decide qué buses están sin señal).
 * `fallbackPrefix` arma el nombre del bus sin identificador: prefijo + número de viaje.
 */
export function useLineLive(lineId: number | null, fallbackPrefix = 'Bus ') {
  const focused = useIsFocused();
  const [trackedLineId, setTrackedLineId] = useState(lineId);
  const [buses, setBuses] = useState<LiveBus[]>([]);
  const [loading, setLoading] = useState(lineId !== null);
  const [error, setError] = useState<unknown>(null);

  // Al cambiar de línea se descarta lo de la anterior en el mismo render.
  if (trackedLineId !== lineId) {
    setTrackedLineId(lineId);
    setBuses([]);
    setLoading(lineId !== null);
    setError(null);
  }

  useEffect(() => {
    if (lineId === null || !focused) return;
    let active = true;

    const offPosition = onRealtime('vehicle:position', (payload) => {
      if (!active || payload.lineId !== lineId) return;
      const fresh: LiveBus = {
        tripId: payload.tripId,
        direction: payload.direction,
        vehicleIdentifier: payload.vehicleIdentifier || `${fallbackPrefix}${payload.tripId}`,
        latitude: payload.latitude,
        longitude: payload.longitude,
        updatedAt: parseMs(payload.at),
        stale: false,
      };
      setBuses((prev) => [...prev.filter((bus) => bus.tripId !== fresh.tripId), fresh]);
    });

    const offEnded = onRealtime('trip:ended', (payload) => {
      if (!active || payload.lineId !== lineId) return;
      setBuses((prev) => prev.filter((bus) => bus.tripId !== payload.tripId));
    });

    void subscribeLine(lineId);

    async function refresh() {
      const startedAt = Date.now();
      try {
        const response = await getLineLive(lineId as number);
        if (!active) return;
        const polled: LiveBus[] = response.vehicles.flatMap((vehicle) =>
          typeof vehicle.latitude === 'number' && typeof vehicle.longitude === 'number'
            ? [
                {
                  tripId: vehicle.tripId,
                  direction: vehicle.direction,
                  vehicleIdentifier: vehicle.vehicleIdentifier || `${fallbackPrefix}${vehicle.tripId}`,
                  latitude: vehicle.latitude,
                  longitude: vehicle.longitude,
                  updatedAt: parseMs(vehicle.at),
                  stale: vehicle.stale || vehicle.signalLost,
                },
              ]
            : [],
        );
        setBuses((prev) => {
          const byTrip = new Map(polled.map((bus) => [bus.tripId, bus]));
          // Una posición de tiempo real recibida durante la consulta es más nueva que la respuesta.
          for (const bus of prev) {
            const current = byTrip.get(bus.tripId);
            if (!bus.stale && bus.updatedAt >= startedAt && (!current || bus.updatedAt > current.updatedAt)) {
              byTrip.set(bus.tripId, bus);
            }
          }
          return Array.from(byTrip.values());
        });
        setError(null);
      } catch (caught) {
        if (active) setError(caught);
      } finally {
        if (active) setLoading(false);
      }
    }

    void refresh();
    const timer = setInterval(() => void refresh(), LIVE_REFRESH_MS);
    // Respaldo ante eventos perdidos: oculta buses con más de 10 minutos sin señal (regla C43).
    const sweep = setInterval(() => {
      const now = Date.now();
      setBuses((prev) => {
        const next = prev.filter((bus) => now - bus.updatedAt <= STALE_VEHICLE_TTL_MS);
        return next.length === prev.length ? prev : next;
      });
    }, 60 * 1000);

    return () => {
      active = false;
      clearInterval(timer);
      clearInterval(sweep);
      offPosition();
      offEnded();
      unsubscribeLine(lineId);
    };
  }, [lineId, focused, fallbackPrefix]);

  return { buses, loading, failed: error !== null, error };
}
