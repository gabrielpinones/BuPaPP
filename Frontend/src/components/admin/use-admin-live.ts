import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { LIVE_REFRESH_MS } from '@/components/network/use-line-live';
import { getLiveVehicles, type LiveVehicle } from '@/services/admin';
import { ApiError } from '@/services/api';
import { onRealtime } from '@/services/realtime';

const STALE_AFTER_MS = 30 * 1000;
const SIGNAL_LOST_TTL_MS = 10 * 60 * 1000;
const SWEEP_INTERVAL_MS = 60 * 1000;

function parseMs(at: string | null | undefined): number {
  const parsed = at ? Date.parse(at) : NaN;
  return Number.isNaN(parsed) ? Date.now() : parsed;
}

/**
 * Vehículos en vivo de toda la operación para el panel de administración.
 * Recibe actualizaciones por Socket.IO (sala admin), hace una carga inicial y un respaldo
 * cada 30 s sin superponer consultas, y barre vehículos vencidos cada 60 s.
 */
export function useAdminLive(): { vehicles: LiveVehicle[]; error: string | null } {
  const focused = useIsFocused();
  const [vehicles, setVehicles] = useState<LiveVehicle[]>([]);
  const [error, setError] = useState<string | null>(null);
  const knownVehiclesRef = useRef<Map<number, LiveVehicle>>(new Map());
  const hasLoadedRef = useRef(false);

  useEffect(() => {
    if (!focused) return;
    let active = true;
    let inFlight = false;
    const pendingUnknownTrips = new Set<number>();
    const socketReceivedAt = new Map<number, number>();
    const endedAtByTrip = new Map<number, number>();

    async function refresh(missingTripId?: number): Promise<void> {
      if (inFlight) {
        if (missingTripId !== undefined) pendingUnknownTrips.add(missingTripId);
        return;
      }
      inFlight = true;
      const startedAt = Date.now();
      let needsFollowUp = false;

      try {
        const res = await getLiveVehicles();
        if (!active) return;

        const polled = res.items.flatMap((v) => {
          if (typeof v.latitude !== 'number' || typeof v.longitude !== 'number') return [];
          const endedAt = endedAtByTrip.get(v.tripId);
          if (endedAt !== undefined && endedAt >= startedAt) return [];
          return [v.signalLost && !v.stale ? { ...v, stale: true } : v];
        });

        const byTrip = new Map<number, LiveVehicle>(polled.map((v) => [v.tripId, v]));
        // Una posición de socket recibida durante la consulta es más nueva que la respuesta.
        for (const prevVehicle of knownVehiclesRef.current.values()) {
          const receivedAt = socketReceivedAt.get(prevVehicle.tripId);
          if (receivedAt === undefined || receivedAt < startedAt || prevVehicle.stale) continue;
          const current = byTrip.get(prevVehicle.tripId);
          if (!current || parseMs(prevVehicle.at) > parseMs(current.at)) {
            byTrip.set(prevVehicle.tripId, prevVehicle);
          }
        }

        for (const [tripId, endedAt] of endedAtByTrip) {
          if (endedAt < startedAt) endedAtByTrip.delete(tripId);
        }

        for (const tripId of pendingUnknownTrips) {
          if (!byTrip.has(tripId)) {
            needsFollowUp = true;
            break;
          }
        }
        pendingUnknownTrips.clear();

        knownVehiclesRef.current = byTrip;
        hasLoadedRef.current = true;
        setVehicles(Array.from(byTrip.values()));
        setError(null);
      } catch (caught) {
        pendingUnknownTrips.clear();
        if (active && !hasLoadedRef.current) {
          setError(
            caught instanceof ApiError
              ? caught.message
              : 'No se pudieron cargar los vehículos en circulación.',
          );
        }
      } finally {
        inFlight = false;
        if (active && needsFollowUp) {
          void refresh();
        }
      }
    }

    const offPosition = onRealtime('vehicle:position', (payload) => {
      if (!active) return;
      if (typeof payload.latitude !== 'number' || typeof payload.longitude !== 'number') return;

      const existing = knownVehiclesRef.current.get(payload.tripId);
      // El evento no trae la línea: un viaje nuevo se completa con /admin/live.
      const line = existing?.line;
      if (!line) {
        void refresh(payload.tripId);
        return;
      }

      const fresh: LiveVehicle = {
        tripId: payload.tripId,
        line,
        direction: payload.direction,
        vehicleIdentifier:
          payload.vehicleIdentifier || existing?.vehicleIdentifier || `Bus ${payload.tripId}`,
        latitude: payload.latitude,
        longitude: payload.longitude,
        at: payload.at,
        stale: false,
        signalLost: false,
      };

      endedAtByTrip.delete(fresh.tripId);
      socketReceivedAt.set(fresh.tripId, Date.now());
      knownVehiclesRef.current.set(fresh.tripId, fresh);
      setVehicles(Array.from(knownVehiclesRef.current.values()));
    });

    const offEnded = onRealtime('trip:ended', (payload) => {
      if (!active) return;
      endedAtByTrip.set(payload.tripId, Date.now());
      socketReceivedAt.delete(payload.tripId);
      if (!knownVehiclesRef.current.delete(payload.tripId)) return;
      setVehicles(Array.from(knownVehiclesRef.current.values()));
    });

    void refresh();
    const timer = setInterval(() => void refresh(), LIVE_REFRESH_MS);

    // Respaldo ante eventos perdidos: oculta vehículos con >10 min sin señal (C43) y marca stale >30 s.
    const sweep = setInterval(() => {
      const now = Date.now();
      let changed = false;
      const nextMap = new Map<number, LiveVehicle>();

      for (const [tripId, vehicle] of knownVehiclesRef.current) {
        const ageMs = now - parseMs(vehicle.at);
        if (ageMs > SIGNAL_LOST_TTL_MS) {
          socketReceivedAt.delete(tripId);
          changed = true;
          continue;
        }
        if (!vehicle.stale && ageMs > STALE_AFTER_MS) {
          nextMap.set(tripId, { ...vehicle, stale: true });
          changed = true;
        } else {
          nextMap.set(tripId, vehicle);
        }
      }

      if (!changed) return;
      knownVehiclesRef.current = nextMap;
      setVehicles(Array.from(nextMap.values()));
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
