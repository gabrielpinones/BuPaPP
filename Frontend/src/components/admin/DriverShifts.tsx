import { useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui';
import { Border, Radius, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getAdminDriver } from '@/services/admin/drivers';

import { dayTime, hhmm, SHIFT_STATUS } from './labels';
import { useReloadable } from './use-panel-action';

const TRIP_STATUS: Record<string, string> = {
  SCHEDULED: 'Programado',
  IN_PROGRESS: 'En curso',
  FINISHED: 'Finalizado',
  CANCELLED: 'Cancelado',
};

const endLabel = (start: string, end: string) =>
  new Date(start).toDateString() === new Date(end).toDateString() ? hhmm(end) : dayTime(end);

export function DriverShifts({ driverId, version }: { driverId: number; version: number }) {
  const theme = useTheme();
  const load = useCallback(() => getAdminDriver(driverId), [driverId]);
  const detail = useReloadable(load, version);

  return (
    <View style={styles.wrapper}>
      <Text role="heading" aria-level={3} style={[Type.bodyStrong, { color: theme.text }]}>
        Turnos programados y en curso
      </Text>
      {detail.error ? (
        <>
          <Text style={[Type.caption, { color: theme.text }]}>{detail.error}</Text>
          <Button
            label="Reintentar"
            variant="secondary"
            fullWidth={false}
            onPress={detail.reload}
          />
        </>
      ) : null}
      {detail.data === null ? (
        detail.error ? null : (
          <Text style={[Type.caption, { color: theme.text }]}>Cargando turnos…</Text>
        )
      ) : detail.data.shifts.length === 0 ? (
        <Text style={[Type.caption, { color: theme.text }]}>Sin turnos programados.</Text>
      ) : (
        detail.data.shifts.map((s) => (
          <View key={s.id} style={[styles.shift, { borderColor: theme.border }]}>
            <Text style={[Type.bodyStrong, { color: theme.text }]}>
              {`${SHIFT_STATUS[s.status]} · ${dayTime(s.scheduledStart)}–${endLabel(s.scheduledStart, s.scheduledEnd)} · Vehículo ${s.vehicleIdentifier ?? `#${s.vehicleId}`}`}
            </Text>
            {s.trips.length === 0 ? (
              <Text style={[Type.caption, { color: theme.text }]}>Sin viajes asignados.</Text>
            ) : (
              s.trips.map((t) => (
                <Text key={t.id} style={[Type.caption, { color: theme.text }]}>
                  {`${t.lineCode ?? `Recorrido #${t.routeId}`} ${t.direction === 'INBOUND' ? 'Vuelta' : 'Ida'} · ${hhmm(t.scheduledStart)} · ${TRIP_STATUS[t.status]}`}
                </Text>
              ))
            )}
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: Spacing.two },
  shift: {
    gap: Spacing.one,
    borderWidth: Border.thin,
    borderRadius: Radius.lg,
    padding: Spacing.two,
  },
});
