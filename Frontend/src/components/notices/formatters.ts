import { historyCopy } from '@/components/passenger/stopRequestCopy';
import {
  toPlainDate,
  type HistoryItem,
  type HistoryStopRequest,
  type PlainDate,
} from '@/services/meService';

export type DateRangePreset = '7d' | '30d' | '90d' | 'all';

export interface DateRangeOption {
  value: DateRangePreset;
  label: string;
  days: number | null;
}

export const DATE_RANGE_OPTIONS: readonly DateRangeOption[] = [
  { value: '7d', label: 'Últimos 7 días', days: 7 },
  { value: '30d', label: 'Últimos 30 días', days: 30 },
  { value: '90d', label: 'Últimos 90 días', days: 90 },
  { value: 'all', label: 'Todas las fechas', days: null },
] as const;

const SANTIAGO_TZ = 'America/Santiago';

function parsePlainDateParts(plain: PlainDate): [number, number, number] {
  const [y, m, d] = plain.split('-').map((n) => Number.parseInt(n, 10));
  return [y, m, d];
}

function addDaysPlainDate(plain: PlainDate, deltaDays: number): PlainDate {
  const [y, m, d] = parsePlainDateParts(plain);
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = String(utc.getUTCFullYear());
  const month = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const day = String(utc.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function computeHistoryDateRange(
  preset: DateRangePreset,
  now: Date = new Date(),
): { from?: PlainDate; to?: PlainDate } {
  const option = DATE_RANGE_OPTIONS.find((item) => item.value === preset);
  if (!option || option.days === null) return {};
  const to = toPlainDate(now);
  const from = addDaysPlainDate(to, -option.days);
  return { from, to };
}

export function getDayKeyChile(iso: string): PlainDate {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return toPlainDate(new Date());
  return toPlainDate(date);
}

export function formatTimeChile(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('es-CL', {
      timeZone: SANTIAGO_TZ,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    const h = String(date.getHours()).padStart(2, '0');
    const m = String(date.getMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  }
}

export function formatTripRange(linkedAt: string, unlinkedAt: string | null): string {
  const start = formatTimeChile(linkedAt);
  if (!unlinkedAt) return start ? `Desde las ${start} (en curso)` : 'En curso';
  const end = formatTimeChile(unlinkedAt);
  return start && end ? `${start} a ${end}` : start || end;
}

function capitalizeFirst(value: string): string {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function formatHistoryDayHeading(plainDate: PlainDate, now: Date = new Date()): string {
  const today = toPlainDate(now);
  if (plainDate === today) return 'Hoy';
  const yesterday = addDaysPlainDate(today, -1);
  if (plainDate === yesterday) return 'Ayer';

  const [year, month, day] = parsePlainDateParts(plainDate);
  const [nowYear] = parsePlainDateParts(today);
  // 15:00 UTC siempre corresponde al mismo día calendario en America/Santiago (UTC-3 / UTC-4).
  const anchor = new Date(Date.UTC(year, month - 1, day, 15, 0, 0));
  const includeYear = year !== nowYear;

  try {
    const formatted = new Intl.DateTimeFormat('es-CL', {
      timeZone: SANTIAGO_TZ,
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      ...(includeYear ? { year: 'numeric' } : {}),
    })
      .format(anchor)
      .replace(/,/g, '');
    return capitalizeFirst(formatted);
  } catch {
    return plainDate;
  }
}

export function formatRelativeNoticeTime(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const elapsedMs = now.getTime() - date.getTime();
  const elapsedMin = Math.floor(elapsedMs / 60_000);
  if (elapsedMin < 1) return 'Hace menos de 1 min';
  if (elapsedMin < 60) return `Hace ${elapsedMin} min`;

  const today = toPlainDate(now);
  const datePlain = toPlainDate(date);
  if (datePlain === today) {
    const hours = Math.max(1, Math.floor(elapsedMin / 60));
    return `Hace ${hours} h`;
  }

  const time = formatTimeChile(iso);
  const yesterday = addDaysPlainDate(today, -1);
  if (datePlain === yesterday) {
    return `Ayer, ${time}`;
  }

  const [year] = parsePlainDateParts(datePlain);
  const [nowYear] = parsePlainDateParts(today);
  const sameYear = year === nowYear;

  try {
    const parts = new Intl.DateTimeFormat('es-CL', {
      timeZone: SANTIAGO_TZ,
      day: 'numeric',
      month: 'short',
      ...(sameYear ? {} : { year: 'numeric' }),
    }).formatToParts(date);
    const dayPart = parts.find((p) => p.type === 'day')?.value ?? '';
    const monthPart = (parts.find((p) => p.type === 'month')?.value ?? '').replace(/\.$/, '');
    const yearPart = parts.find((p) => p.type === 'year')?.value ?? '';
    const dateText = sameYear ? `${dayPart} ${monthPart}` : `${dayPart} ${monthPart} ${yearPart}`;
    return `${dateText}, ${time}`;
  } catch {
    return `${datePlain}, ${time}`;
  }
}

export function formatRequestStatus(request: HistoryStopRequest): string {
  const stopName = request.stop?.name ?? 'Paradero';
  if (request.status === 'CLOSED' && request.closeReason) {
    return historyCopy.closed(request.closeReason, stopName);
  }
  if (request.status === 'SENT' || request.status === 'NEXT') {
    return historyCopy.open[request.status];
  }
  return '';
}

export interface HistorySection {
  key: string;
  title: string;
  data: HistoryItem[];
}

export function groupHistoryByDay(items: HistoryItem[], now: Date = new Date()): HistorySection[] {
  const sections: HistorySection[] = [];
  const byDay = new Map<string, HistorySection>();

  for (const item of items) {
    const dayKey = getDayKeyChile(item.linkedAt);
    let section = byDay.get(dayKey);
    if (!section) {
      section = {
        key: dayKey,
        title: formatHistoryDayHeading(dayKey, now),
        data: [],
      };
      byDay.set(dayKey, section);
      sections.push(section);
    }
    section.data.push(item);
  }

  return sections;
}
