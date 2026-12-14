import type { Href } from 'expo-router';
import {
  AlarmClock,
  Bell,
  BellRing,
  Bus,
  CalendarClock,
  CircleX,
  Clock,
  LocateOff,
  MapPinOff,
  Pause,
  Play,
  RouteOff,
  Siren,
  TriangleAlert,
  Wrench,
  type LucideIcon,
} from 'lucide-react-native';

import { NOTICE_TYPES, UNKNOWN_NOTICE } from '@/components/account/noticeTypes';
import { ApiError } from '@/services/api';
import type { LinkEndReason } from '@/services/linksService';
import type { AppNotification, PassengerNotificationType } from '@/services/notificationsService';

export interface NoticeDisplayMeta {
  title: string;
  icon: LucideIcon;
}

const NOTICE_ICONS: Record<string, LucideIcon> = {
  STOP_NEXT: BellRing,
  TRIP_ENDED_EARLY: RouteOff,
  TRIP_CANCELLED: CircleX,
  ROUTE_INCIDENT: TriangleAlert,
  FAVORITE_LINE_SUSPENDED: Pause,
  FAVORITE_LINE_REACTIVATED: Play,
  SHIFT_UPCOMING: Clock,
  ASSIGNMENT_CHANGED: CalendarClock,
  GPS_LOST: MapPinOff,
  VEHICLE_STATUS_CHANGED: Bus,
  SHIFT_NOT_STARTED: AlarmClock,
  NEW_INCIDENT: Siren,
  VEHICLE_OUT_OF_SERVICE: Wrench,
  LOCATION_STALE: LocateOff,
};

export function getNoticeMeta(type: PassengerNotificationType): NoticeDisplayMeta {
  const copy = NOTICE_TYPES[type] ?? UNKNOWN_NOTICE;
  const icon = NOTICE_ICONS[type] ?? Bell;
  return { title: copy.title, icon };
}

export function resolveNoticeRoute(notice: AppNotification): Href | null {
  if (notice.relatedType === 'trip') {
    return '/viaje';
  }
  if (
    notice.relatedType === 'line' &&
    Number.isInteger(notice.relatedId) &&
    notice.relatedId > 0
  ) {
    return { pathname: '/linea/[id]', params: { id: String(notice.relatedId) } };
  }
  return null;
}

export function resolveNoticeHint(notice: AppNotification): string | undefined {
  if (notice.relatedType === 'trip') return 'Abre el viaje';
  if (
    notice.relatedType === 'line' &&
    Number.isInteger(notice.relatedId) &&
    notice.relatedId > 0
  ) {
    return 'Abre la línea';
  }
  if (notice.readAt === null) return 'Marca el aviso como leído';
  return undefined;
}

export interface ScreenErrorCopy {
  title: string;
  message: string;
}

export function isOfflineError(error: unknown): boolean {
  if (error instanceof ApiError) return error.status === 0;
  return error instanceof TypeError;
}

export function describeNoticesLoadError(error: unknown): ScreenErrorCopy {
  if (isOfflineError(error)) {
    return {
      title: 'Sin conexión',
      message: 'Revisa tu conexión a internet e inténtalo de nuevo.',
    };
  }
  return {
    title: 'No pudimos cargar tus avisos',
    message: 'Inténtalo de nuevo en unos segundos.',
  };
}

export function describeMarkReadError(): ScreenErrorCopy {
  return {
    title: 'No se pudo marcar como leído',
    message: 'Revisa tu conexión e inténtalo de nuevo.',
  };
}

export function describeDeleteNoticeError(): ScreenErrorCopy {
  return {
    title: 'No se pudo borrar el aviso',
    message: 'Lo devolvimos a tu lista. Inténtalo de nuevo.',
  };
}

export type HistoryErrorKind = 'offline' | 'forbidden' | 'validation' | 'generic';

export interface HistoryErrorCopy extends ScreenErrorCopy {
  kind: HistoryErrorKind;
}

export function describeHistoryLoadError(error: unknown): HistoryErrorCopy {
  if (isOfflineError(error)) {
    return {
      kind: 'offline',
      title: 'Sin conexión',
      message: 'Revisa tu conexión a internet e inténtalo de nuevo.',
    };
  }
  if (error instanceof ApiError) {
    if (error.status === 403 || error.code === 'FORBIDDEN') {
      return {
        kind: 'forbidden',
        title: 'Esta sección requiere una cuenta',
        message: 'Inicia sesión para ver tu historial de viajes.',
      };
    }
    if (error.status === 400 || error.code === 'VALIDATION_ERROR') {
      return {
        kind: 'validation',
        title: 'No pudimos aplicar esos filtros',
        message: 'Quita los filtros e inténtalo de nuevo.',
      };
    }
  }
  return {
    kind: 'generic',
    title: 'No pudimos cargar tu historial',
    message: 'Inténtalo de nuevo en unos segundos.',
  };
}

export function describeLinesFilterError(): ScreenErrorCopy {
  return {
    title: 'No pudimos cargar las líneas',
    message: 'Puedes seguir viendo todos tus viajes o volver a intentar.',
  };
}

export function describeEndReason(endReason: LinkEndReason | null): string {
  switch (endReason) {
    case 'TRIP_FINISHED':
      return 'El bus terminó su recorrido';
    case 'TRIP_CANCELLED':
      return 'El viaje se canceló';
    case 'UNLINKED':
      return 'Te desvinculaste del bus';
    default:
      return 'Viaje en curso';
  }
}
