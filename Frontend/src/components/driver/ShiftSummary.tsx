import { Text } from 'react-native';

import { Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Shift, Trip } from '@/services/driverService';

import { hhmm } from './driverRules';

export interface ShiftSummaryProps {
  shift: Shift | null;
  loading: boolean;
  tripInProgress: Trip | undefined;
}

/** Resumen del turno en la hoja inferior plegada. */
export function ShiftSummary({ shift, loading, tripInProgress }: ShiftSummaryProps) {
  const theme = useTheme();
  const row = [Type.body, { color: theme.text }];

  if (!shift) {
    return (
      <Text style={[Type.body, { color: theme.textSecondary }]}>
        {loading ? 'Cargando turno…' : 'Sin turnos asignados.'}
      </Text>
    );
  }

  return (
    <>
      <Text style={[Type.heading, { color: theme.text }]}>
        {shift.status === 'SCHEDULED' ? 'Próximo turno' : 'Turno en curso'}
      </Text>
      <Text style={row}>Vehículo: {shift.vehicle?.identifier ?? '—'}</Text>
      <Text style={row}>
        Horario: {hhmm(shift.scheduledStart)} – {hhmm(shift.scheduledEnd)}
      </Text>
      {tripInProgress && <Text style={row}>Viaje {tripInProgress.sequence} en curso</Text>}
    </>
  );
}
