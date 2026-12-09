import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';

import { LIVE_REFRESH_MS } from '@/components/network/use-line-live';
import { getLiveVehicles, type LiveVehicle } from '@/services/admin';
import { ApiError } from '@/services/api';
import { onRealtime } from '@/services/realtime';

const STALE_AFTER_MS = 30 * 1000;
const SWEEP_INTERVAL_MS = 60 * 1000;
const UNKNOWN_TRIP_REFRESH_MS = 10 * 1000;
// Una posición rezagada que llega tras trip:ended no debe revivir el viaje.
const ENDED_MEMORY_MS = 60 * 1000;

/**
 * Vehículos en curso de toda la operación (ADM-04). El socket de la sala admin
 * trae las posiciones; /admin/live da la carga inicial, los viajes nuevos (el
 * evento no trae la línea) y un respaldo cada 30 s. A diferencia del mapa
 * público, el admin sigue viendo los vehículos sin señal.
 */
export function useAdminLive(): { vehicles: LiveVehicle[]; error: string | null } {
  const focused = useIsFocused();
  const [vehicles, setVehicles] = useState<LiveVehicle[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!focused) return;
    let active = true;
    let inFlight = false;
    let lastRefreshAt = 0;
    let known = new Map<number, LiveVehicle>();
    const socketReceivedAt = new Map<number, number>();
    const endedAt = new Map<number, number>();

    const publish = () => setVehicles(Array.from(known.values()));
    const recentlyEnded = (tripId: number) => {
      const at = endedAt.get(tripId);
      return at !== undefined && Date.now() - at < ENDED_MEMORY_MS;
    };

    async function refresh() {
      if (inFlight) return;
      inFlight = true;
      const startedAt = Date.now();
      lastRefreshAt = startedAt;
      try {
        const res = await getLiveVehicles();
        if (!active) return;
        const next = new Map(
          res.items.filter((v) => !recentlyEnded(v.tripId)).map((v) => [v.tripId, v]),
        );
        // Una posición de socket recibida durante la consulta es más nueva que la respuesta.
        for (const [tripId, vehicle] of known) {
          if ((socketReceivedAt.get(tripId) ?? 0) >= startedAt && !recentlyEnded(tripId)) {
            next.set(tripId, vehicle);
          }
        }
        known = next;
        publish();
        setError(null);
      } catch (caught) {
        if (active) {
          setError(
            caught instanceof ApiError
              ? caught.message
              : 'No se pudieron cargar los vehículos en circulación.',
          );
        }
      } finally {
        inFlight = false;
      }
    }

    const offPosition = onRealtime('vehicle:position', (payload) => {
      if (!active || recentlyEnded(payload.tripId)) return;
      const existing = known.get(payload.tripId);
      if (!existing) {
        if (Date.now() - lastRefreshAt >= UNKNOWN_TRIP_REFRESH_MS) void refresh();
        return;
      }
      if (Date.parse(payload.at) < Date.parse(existing.at)) return;
      known.set(payload.tripId, {
        ...existing,
        direction: payload.direction,
        latitude: payload.latitude,
        longitude: payload.longitude,
        at: payload.at,
        stale: false,
        signalLost: false,
      });
      socketReceivedAt.set(payload.tripId, Date.now());
      publish();
    });

    const offEnded = onRealtime('trip:ended', (payload) => {
      if (!active) return;
      endedAt.set(payload.tripId, Date.now());
      socketReceivedAt.delete(payload.tripId);
      if (known.delete(payload.tripId)) publish();
    });

    void refresh();
    const timer = setInterval(() => void refresh(), LIVE_REFRESH_MS);
    const sweep = setInterval(() => {
      const now = Date.now();
      let changed = false;
      for (const [tripId, vehicle] of known) {
        if (!vehicle.stale && now - Date.parse(vehicle.at) > STALE_AFTER_MS) {
          known.set(tripId, { ...vehicle, stale: true });
          changed = true;
        }
      }
      for (const [tripId, at] of endedAt) {
        if (now - at >= ENDED_MEMORY_MS) endedAt.delete(tripId);
      }
      if (changed) publish();
    }, SWEEP_INTERVAL_MS);

    return () => {
      active = false;
      clearInterval(timer);
      clearInterval(sweep);
      offPosition();
      offEnded();
    };
  }, [focused]);

  return { vehicles, error };
}
