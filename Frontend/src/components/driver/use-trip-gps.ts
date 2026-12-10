import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '@/services/api';
import {
  pushReading,
  requeue,
  takeBatch,
  toLocationPayload,
  type LocationPayload,
} from '@/services/driverGpsBuffer';
import { postLocations } from '@/services/driverService';

export type GpsStatus = 'idle' | 'requesting' | 'denied' | 'active' | 'unavailable';

export interface TripGpsState {
  status: GpsStatus;
  lastSentAt: number | null;
  pending: number;
  error: string | null;
}

const SEND_INTERVAL_MS = 5 * 1000;
const BACKOFF_MAX_MS = 60 * 1000;

const SERVICES_OFF_MESSAGE = 'Activa la ubicación del teléfono para compartir la posición del bus.';
const WATCH_ERROR_MESSAGE = 'No se pudo leer la ubicación del teléfono.';
const SEND_ERROR_MESSAGE = 'No se pudo enviar la ubicación.';
const INACCURATE_MESSAGE = 'Señal GPS imprecisa: los pasajeros no ven la posición.';

function backoffMs(failures: number): number {
  return Math.min(SEND_INTERVAL_MS * 2 ** (failures - 1), BACKOFF_MAX_MS);
}

/**
 * Comparte la posición del conductor mientras hay un viaje en curso: lee el GPS, acumula las
 * lecturas y las envía en lotes cada 5 s. Sin conexión el lote vuelve al buffer y los reintentos
 * se espacian (5, 10, 20, 40 y 60 s).
 */
export function useTripGps(tripId: number | null): TripGpsState & { retryPermission: () => void } {
  const [trackedTripId, setTrackedTripId] = useState(tripId);
  const [status, setStatus] = useState<GpsStatus>(tripId === null ? 'idle' : 'requesting');
  const [lastSentAt, setLastSentAt] = useState<number | null>(null);
  const [pending, setPending] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [permissionAttempt, setPermissionAttempt] = useState(0);
  // El buffer sobrevive a un reintento de permiso del mismo viaje; se vacía al cambiar de viaje.
  const bufferRef = useRef<{ tripId: number | null; items: LocationPayload[] }>({
    tripId: null,
    items: [],
  });

  if (trackedTripId !== tripId) {
    setTrackedTripId(tripId);
    setStatus(tripId === null ? 'idle' : 'requesting');
    setLastSentAt(null);
    setPending(0);
    setError(null);
  }

  useEffect(() => {
    if (tripId === null) return;
    const id = tripId;
    let active = true;
    let subscription: Location.LocationSubscription | null = null;
    let interval: ReturnType<typeof setInterval> | null = null;
    let backoffTimer: ReturnType<typeof setTimeout> | null = null;
    let sending = false;
    let failures = 0;

    if (bufferRef.current.tripId !== id) bufferRef.current = { tripId: id, items: [] };
    const buffer = bufferRef.current;

    const clearTimers = () => {
      if (interval !== null) clearInterval(interval);
      if (backoffTimer !== null) clearTimeout(backoffTimer);
      interval = null;
      backoffTimer = null;
    };

    const stop = () => {
      active = false;
      subscription?.remove();
      subscription = null;
      clearTimers();
    };

    const startInterval = () => {
      interval = setInterval(() => void flush(), SEND_INTERVAL_MS);
    };

    async function flush() {
      if (!active || sending || buffer.items.length === 0) return;
      sending = true;
      const { batch, rest } = takeBatch(buffer.items);
      buffer.items = rest;
      try {
        const result = await postLocations(id, batch);
        if (!active) return;
        failures = 0;
        // El backend descarta lecturas con precisión peor que su umbral (50 m) sin dar error.
        if (result.accepted === 0 && result.discardedAccuracy > 0) {
          setError(INACCURATE_MESSAGE);
        } else {
          setLastSentAt(Date.now());
          setError(null);
        }
      } catch (e) {
        const retryable =
          !(e instanceof ApiError) || e.status === 0 || e.status === 408 || e.status === 429 || e.status >= 500;
        // El buffer sobrevive a un reintento de permiso: el lote se devuelve aunque este efecto ya terminó.
        if (retryable) buffer.items = requeue(buffer.items, batch);
        if (!active) return;
        const tripGone =
          e instanceof ApiError &&
          (e.status === 404 || (e.status === 409 && e.code === 'TRIP_NOT_IN_PROGRESS'));
        if (tripGone) {
          stop();
          buffer.items = [];
          setStatus('idle');
          setPending(0);
          setError(null);
          return;
        }
        if (!retryable) {
          // Un 4xx no se arregla reenviando el mismo lote.
          setError(e instanceof ApiError ? e.message : SEND_ERROR_MESSAGE);
        } else {
          failures += 1;
          clearTimers();
          backoffTimer = setTimeout(() => {
            backoffTimer = null;
            startInterval();
            void flush();
          }, backoffMs(failures));
          setError(SEND_ERROR_MESSAGE);
        }
      } finally {
        sending = false;
      }
      if (active) setPending(buffer.items.length);
    }

    function onPosition(location: Location.LocationObject) {
      if (!active) return;
      const payload = toLocationPayload({
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
        accuracy: location.coords.accuracy ?? null,
        timestamp: location.timestamp,
      });
      if (payload === null) return;
      buffer.items = pushReading(buffer.items, payload);
      setPending(buffer.items.length);
      // Una lectura tras un error del watch indica que el GPS se recuperó.
      setStatus((prev) => (prev === 'unavailable' ? 'active' : prev));
    }

    function onWatchError() {
      if (!active) return;
      setStatus('unavailable');
      setError(WATCH_ERROR_MESSAGE);
    }

    async function start() {
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!active) return;
        if (!permission.granted) {
          setStatus('denied');
          setError(null);
          return;
        }
        const servicesEnabled = await Location.hasServicesEnabledAsync();
        if (!active) return;
        if (!servicesEnabled) {
          setStatus('unavailable');
          setError(SERVICES_OFF_MESSAGE);
          return;
        }
        const watch = await Location.watchPositionAsync(
          // distanceInterval 0: con el bus detenido igual llegan lecturas y no se dispara GPS_LOST.
          { accuracy: Location.Accuracy.High, timeInterval: SEND_INTERVAL_MS, distanceInterval: 0 },
          onPosition,
          onWatchError,
        );
        if (!active) {
          watch.remove();
          return;
        }
        subscription = watch;
        setStatus('active');
        setError(null);
        setPending(buffer.items.length);
        startInterval();
      } catch {
        if (!active) return;
        setStatus('unavailable');
        setError(WATCH_ERROR_MESSAGE);
      }
    }

    void start();
    return stop;
  }, [tripId, permissionAttempt]);

  const retryPermission = useCallback(() => {
    if (tripId === null || (status !== 'denied' && status !== 'unavailable')) return;
    setStatus('requesting');
    setError(null);
    setPermissionAttempt((n) => n + 1);
  }, [tripId, status]);

  return { status, lastSentAt, pending, error, retryPermission };
}
