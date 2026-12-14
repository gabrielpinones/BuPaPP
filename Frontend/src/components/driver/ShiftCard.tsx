import type { ReactNode } from 'react';
import { Text } from 'react-native';

import { Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Shift, TripStatus } from '@/services/driverService';

import { hhmm, STATUS_LABEL } from './driverRules';
import { SectionCard, SectionLabel } from './SectionCard';

const TRIP_LABEL: Record<TripStatus, string> = {
  SCHEDULED: 'Programado',
  IN_PROGRESS: 'En curso',
  FINISHED: 'Finalizado',
  CANCELLED: 'Cancelado',
};

export interface ShiftCardProps {
  shift: Shift;
  /** Acciones de la etapa del turno, bajo la lista de viajes. */
  children?: ReactNode;
}

/** Turno y viajes (VEH-01 y VEH-03). */
export function ShiftCard({ shift, children }: ShiftCardProps) {
  const theme = useTheme();
  const row = [Type.body, { color: theme.text }];

  return (
    <SectionCard title={shift.status === 'SCHEDULED' ? 'Próximo turno' : 'Turno en curso'}>
      <Text style={row}>
        Vehículo: {shift.vehicle?.identifier ?? '—'}
        {shift.vehicle ? ` · ${STATUS_LABEL[shift.vehicle.status]}` : ''}
      </Text>
      <Text style={row}>
        Horario: {hhmm(shift.scheduledStart)} – {hhmm(shift.scheduledEnd)}
      </Text>
      {shift.actualStart && <Text style={row}>Iniciado a las {hhmm(shift.actualStart)}</Text>}

      <SectionLabel>Viajes</SectionLabel>
      {shift.trips.length === 0 && (
        <Text style={[Type.body, { color: theme.textSecondary }]}>Sin viajes asignados.</Text>
      )}
      {shift.trips.map((t) => (
        <Text key={t.id} style={row}>
          Viaje {t.sequence} · Recorrido n.º {t.routeId} · {hhmm(t.scheduledStart)} ·{' '}
          {TRIP_LABEL[t.status]}
        </Text>
      ))}

      {children}
    </SectionCard>
  );
}
