import { useEffect, useMemo, useRef, useState } from 'react';

import {
  describeCancelRequestError,
  describeStopRequestError,
  isApiCode,
  isTransientRequestError,
} from '@/components/passenger/errors';
import type { StopRequestNotice } from '@/components/passenger/stopRequestCopy';
import { requestKeyOf, type ActionNotice } from '@/components/passenger/stopRequests';
import {
  applyCancelledStopRequest,
  applyCreatedStopRequest,
  getActiveTripSnapshot,
  syncActiveLink,
} from '@/components/passenger/use-active-trip';
import {
  cancelStopRequest,
  newIdempotencyKey,
  requestStop,
  type LinkState,
  type StopRequestItem,
} from '@/services/linksService';

/** Elegir paradero, pedir la parada (con reintento idempotente) y cancelarla. */
export function useStopRequestActions(
  link: LinkState | null,
  openRequest: StopRequestItem | null,
  latestClosedRequest: StopRequestItem | null,
) {
  const [selectedStopId, setSelectedStopId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [actionNotice, setActionNotice] = useState<ActionNotice | null>(null);
  const [dismissedClosedId, setDismissedClosedId] = useState<number | null>(null);

  // Cerrojos sincrónicos: un segundo toque llega antes de que React vuelva a pintar.
  const submittingRef = useRef(false);
  const cancellingRef = useRef(false);
  // Clave de idempotencia del último intento que falló por red: se reutiliza solo para el
  // mismo paradero en la misma vinculación.
  const attemptRef = useRef<{ stopId: number; key: string; linkId: number } | null>(null);

  // Si aparece una solicitud abierta (por ejemplo, la que creó un intento cuya respuesta se
  // perdió), la clave de ese intento ya cumplió su función.
  useEffect(() => {
    if (openRequest) attemptRef.current = null;
  }, [openRequest]);

  const selectedStop = useMemo(() => {
    if (openRequest || selectedStopId === null || !link) return null;
    return link.stops.find((stop) => stop.stopId === selectedStopId) ?? null;
  }, [link, openRequest, selectedStopId]);

  const showNotice = (notice: StopRequestNotice) => {
    setActionNotice({ notice, requestKey: requestKeyOf(getActiveTripSnapshot().link) });
  };

  const selectStop = (stopId: number) => {
    if (openRequest || submitting) return;
    if (attemptRef.current?.stopId !== stopId) {
      attemptRef.current = null;
    }
    setSelectedStopId(stopId);
    setActionNotice(null);
    if (latestClosedRequest) {
      setDismissedClosedId(latestClosedRequest.id);
    }
  };

  const requestSelectedStop = async () => {
    if (!link || !selectedStop || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setActionNotice(null);

    const stopId = selectedStop.stopId;
    const stopName = selectedStop.name;
    const linkId = link.id;
    const previous = attemptRef.current;
    const key =
      previous && previous.stopId === stopId && previous.linkId === linkId
        ? previous.key
        : newIdempotencyKey();
    attemptRef.current = { stopId, key, linkId };

    try {
      let response = await requestStop(linkId, { stopId }, key);
      // Esa clave ya había creado una solicitud que después se cerró: se pide una nueva.
      if (response.duplicated && response.request.status === 'CLOSED') {
        const retryKey = newIdempotencyKey();
        attemptRef.current = { stopId, key: retryKey, linkId };
        response = await requestStop(linkId, { stopId }, retryKey);
      }
      attemptRef.current = null;
      setSelectedStopId(null);
      setActionNotice(null);
      applyCreatedStopRequest(response.request);
    } catch (error) {
      if (isTransientRequestError(error)) {
        // Error de red o 5xx: se conserva la clave para reintentar el mismo intento.
        showNotice(describeStopRequestError(error, stopName));
      } else {
        attemptRef.current = null;
        if (
          isApiCode(error, 'STOP_ALREADY_PASSED') ||
          isApiCode(error, 'STOP_NOT_IN_ROUTE')
        ) {
          setSelectedStopId(null);
          showNotice(describeStopRequestError(error, stopName));
          void syncActiveLink(link.id);
        } else if (isApiCode(error, 'OPEN_REQUEST_EXISTS')) {
          setSelectedStopId(null);
          showNotice(describeStopRequestError(error, stopName));
          void syncActiveLink(link.id);
        } else if (
          isApiCode(error, 'TRIP_NOT_IN_PROGRESS') ||
          isApiCode(error, 'LINKAGE_CLOSED')
        ) {
          setSelectedStopId(null);
          void syncActiveLink(link.id);
        } else {
          showNotice(describeStopRequestError(error, stopName));
        }
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const cancelOpenRequest = async () => {
    if (!link || !openRequest || cancellingRef.current) return;
    cancellingRef.current = true;
    setCancelling(true);
    setActionNotice(null);

    try {
      const cancelled = await cancelStopRequest(link.id, openRequest.id);
      attemptRef.current = null;
      setDismissedClosedId(null);
      applyCancelledStopRequest(cancelled);
    } catch (error) {
      if (isApiCode(error, 'REQUEST_NOT_SENT') || isApiCode(error, 'REQUEST_NOT_FOUND')) {
        await syncActiveLink(link.id);
        if (isApiCode(error, 'REQUEST_NOT_SENT')) {
          showNotice(describeCancelRequestError(error));
        }
      } else {
        showNotice(describeCancelRequestError(error));
      }
    } finally {
      cancellingRef.current = false;
      setCancelling(false);
    }
  };

  // Tras salir del bus no queda nada de la vinculación anterior.
  const reset = () => {
    attemptRef.current = null;
    setSelectedStopId(null);
    setActionNotice(null);
    setDismissedClosedId(null);
  };

  return {
    selectedStop,
    submitting,
    cancelling,
    actionNotice,
    dismissedClosedId,
    selectStop,
    requestSelectedStop,
    cancelOpenRequest,
    reset,
  };
}
