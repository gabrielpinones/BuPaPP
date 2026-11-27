import { stopRequestCopy, type StopRequestNotice } from '@/components/passenger/stopRequestCopy';
import { ApiError } from '@/services/api';
import { extractLinkCode } from '@/services/linksService';
import type { LineDetail, RouteDirection } from '@/services/networkService';

const DIGITS_ONLY_CODE = /^\d{3,6}$/;

export interface ErrorNotice {
  title: string;
  message?: string;
}

/**
 * Normaliza la entrada del código del bus: acepta un código completo (VB-001), una URL de QR
 * o solo los dígitos (001 -> VB-001). Devuelve null si no cumple el formato.
 */
export function normalizeLinkCodeInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const extracted = extractLinkCode(trimmed);
  if (extracted) return extracted;
  if (DIGITS_ONLY_CODE.test(trimmed)) {
    return `VB-${trimmed}`;
  }
  return null;
}

/** Evita duplicar la palabra «Bus» si el identificador del vehículo ya la incluye. */
export function formatVehicleLabel(vehicleIdentifier: string): string {
  const clean = vehicleIdentifier.trim();
  if (!clean) return 'Bus en servicio';
  return /^bus\b/i.test(clean) ? clean : `Bus ${clean}`;
}

/** Obtiene «Hacia {terminal}» desde el detalle de línea; mientras carga muestra sentido y nombre. */
export function formatDirectionSubtitle(
  direction: RouteDirection,
  lineName: string,
  lineDetail: LineDetail | null,
): string {
  if (lineDetail) {
    const activeRoute =
      lineDetail.routes.find((route) => route.isActive && route.direction === direction) ??
      lineDetail.routes.find((route) => route.direction === direction);
    if (activeRoute && activeRoute.stops.length > 0) {
      const ordered = activeRoute.stops.toSorted((a, b) => a.stopOrder - b.stopOrder);
      for (let i = ordered.length - 1; i >= 0; i -= 1) {
        const name = ordered[i]?.stop?.name;
        if (name) return `Hacia ${name}`;
      }
    }
  }
  const dirLabel = direction === 'OUTBOUND' ? 'Sentido ida' : 'Sentido vuelta';
  return lineName ? `${dirLabel} · ${lineName}` : dirLabel;
}

/** Errores transitorios de red o servidor en los que se conserva la misma clave de idempotencia. */
export function isTransientRequestError(error: unknown): boolean {
  if (error instanceof ApiError) {
    return error.status === 0 || error.status >= 500;
  }
  return true;
}

export function isApiCode(error: unknown, code: string): boolean {
  return error instanceof ApiError && error.code === code;
}

export function describeGuestStartError(error: unknown): ErrorNotice {
  if (error instanceof ApiError) {
    if (error.status === 429) {
      return {
        title: 'Hiciste demasiados intentos.',
        message: 'Espera unos minutos o inicia sesión con tu cuenta.',
      };
    }
    if (error.status === 0) {
      return {
        title: 'No pudimos conectarnos.',
        message: 'Revisa tu conexión a internet e inténtalo de nuevo.',
      };
    }
  }
  return {
    title: 'VoyBus tuvo un problema.',
    message: 'Inténtalo de nuevo en unos momentos.',
  };
}

export function describeLinkLookupError(
  error: unknown,
  mode: 'qr' | 'code',
): { fieldError?: string; banner?: ErrorNotice } {
  if (error instanceof ApiError) {
    if (error.status === 404 || error.code === 'LINK_CODE_NOT_FOUND') {
      if (mode === 'code') {
        return {
          fieldError: 'No existe un bus en servicio con ese código. Revisa el número bajo el QR.',
        };
      }
      return {
        banner: {
          title: 'No encontramos un bus en recorrido con ese código.',
          message: 'Verifica que el bus esté en servicio o escribe el código bajo el QR.',
        },
      };
    }
    if (error.status === 429 || error.code === 'RATE_LIMITED') {
      return {
        banner: {
          title: 'Hiciste demasiados intentos.',
          message: 'Espera unos minutos e inténtalo de nuevo.',
        },
      };
    }
    if (error.status === 0) {
      return {
        banner: {
          title: 'No pudimos conectarnos.',
          message: 'Revisa tu conexión a internet e inténtalo de nuevo.',
        },
      };
    }
  }
  return {
    banner: {
      title: 'VoyBus tuvo un problema.',
      message: 'Inténtalo de nuevo en unos momentos.',
    },
  };
}

export function describeStopRequestError(error: unknown, stopName: string): StopRequestNotice {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'TOO_CLOSE_TO_STOP':
        return stopRequestCopy.tooClose(stopName);
      case 'OPEN_REQUEST_EXISTS':
        return {
          variant: 'error',
          title: 'Ya tienes una parada solicitada.',
          message: 'Cancela tu solicitud actual si quieres elegir otro paradero.',
        };
      case 'STOP_ALREADY_PASSED':
        return {
          variant: 'error',
          title: 'El bus ya pasó por ese paradero.',
          message: 'Elige uno de los paraderos que quedan adelante.',
        };
      case 'STOP_NOT_IN_ROUTE':
        return {
          variant: 'error',
          title: 'Ese paradero no pertenece a este recorrido.',
          message: 'Elige otro paradero de la lista.',
        };
      case 'IDEMPOTENCY_MISMATCH':
        return {
          variant: 'error',
          title: 'No pudimos procesar la solicitud.',
          message: 'Toca el botón para enviarla de nuevo.',
        };
      case 'STOP_REQUEST_LIMIT':
        return {
          variant: 'error',
          title: 'Alcanzaste el máximo de solicitudes de este viaje.',
          message: 'Usa el timbre del bus para pedir tu parada.',
        };
      case 'RATE_LIMITED':
        return {
          variant: 'error',
          title: 'Hiciste muchas solicitudes seguidas.',
          message: 'Espera unos segundos e inténtalo de nuevo.',
        };
    }
    if (error.status === 429) {
      return {
        variant: 'error',
        title: 'Hiciste muchas solicitudes seguidas.',
        message: 'Espera unos segundos e inténtalo de nuevo.',
      };
    }
    if (error.status === 0) {
      return {
        variant: 'error',
        title: 'No pudimos conectarnos.',
        message: 'Revisa tu conexión a internet e inténtalo de nuevo.',
      };
    }
  }
  return {
    variant: 'error',
    title: 'VoyBus tuvo un problema.',
    message: 'Inténtalo de nuevo en unos momentos.',
  };
}

export function describeCancelRequestError(error: unknown): StopRequestNotice {
  if (error instanceof ApiError) {
    if (error.code === 'REQUEST_NOT_SENT') {
      return {
        variant: 'stale',
        title: 'Ya no se puede cancelar.',
        message: 'Tu parada ya es la próxima.',
      };
    }
    if (error.status === 429) {
      return {
        variant: 'error',
        title: 'Hiciste muchas solicitudes seguidas.',
        message: 'Espera unos segundos e inténtalo de nuevo.',
      };
    }
    if (error.status === 0) {
      return {
        variant: 'error',
        title: 'No pudimos conectarnos.',
        message: 'Revisa tu conexión a internet e inténtalo de nuevo.',
      };
    }
  }
  return {
    variant: 'error',
    title: 'VoyBus tuvo un problema.',
    message: 'Inténtalo de nuevo en unos momentos.',
  };
}

export function describeUnlinkError(error: unknown): string {
  if (error instanceof ApiError && error.status === 0) {
    return 'No pudimos conectarnos. Revisa tu conexión e inténtalo de nuevo.';
  }
  return 'No pudimos cerrar la vinculación. Inténtalo de nuevo.';
}
