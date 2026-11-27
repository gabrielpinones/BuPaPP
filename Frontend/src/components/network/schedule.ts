import type { RouteSchedule } from '@/services/networkService';

const DAY_NAMES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

// Orden de la semana para mostrar: lunes primero y domingo al final.
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function describeDays(days: number[]): string {
  if (days.length === 1) return capitalize(DAY_NAMES[days[0]]);
  if (days.length === 2) return `${capitalize(DAY_NAMES[days[0]])} y ${DAY_NAMES[days[1]]}`;
  return `${capitalize(DAY_NAMES[days[0]])} a ${DAY_NAMES[days[days.length - 1]]}`;
}

/**
 * Agrupa los horarios por días consecutivos con el mismo tramo y los da como texto:
 * «Lunes a viernes, 06:30 a 22:30». dayOfWeek: 0 = domingo ... 6 = sábado.
 */
export function formatSchedules(schedules: RouteSchedule[]): string[] {
  const byDay = new Map(schedules.map((item) => [item.dayOfWeek, item]));
  const lines: string[] = [];
  let group: number[] = [];
  let key = '';

  const flush = () => {
    if (group.length === 0) return;
    const [start, end] = key.split('|');
    lines.push(`${describeDays(group)}, ${start} a ${end}`);
    group = [];
  };

  for (const day of WEEK_ORDER) {
    const item = byDay.get(day);
    if (!item) {
      flush();
      continue;
    }
    const itemKey = `${item.startTime}|${item.endTime}`;
    // Se corta el grupo cuando cambia el horario o al pasar de sábado a domingo.
    if (group.length > 0 && (itemKey !== key || day === 0)) flush();
    key = itemKey;
    group.push(day);
  }
  flush();
  return lines;
}
