import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Banner, BANNER_ICONS, Button, TextField } from '@/components/ui';
import { Border, Radius, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { AdminShift, NewShift, ShiftChanges } from '@/services/admin/shifts';

import { DriverPicker } from './DriverPicker';
import { parseLocalDateTime, shiftWindow, toDateField, toTimeField } from './shiftRules';
import { VehiclePicker } from './VehiclePicker';

type Errors = { date?: string; startTime?: string; endTime?: string; form?: string };

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_ERROR = 'Escribe la fecha como dd/mm/aaaa.';
const TIME_ERROR = 'Escribe la hora como hh:mm.';

export function ShiftForm({
  shift,
  busy,
  onSubmit,
  onCancel,
}: {
  shift?: AdminShift;
  busy: boolean;
  onSubmit: (data: NewShift | ShiftChanges) => void;
  onCancel: () => void;
}) {
  const theme = useTheme();
  const [driverId, setDriverId] = useState<number | null>(shift?.driver.id ?? null);
  const [vehicleId, setVehicleId] = useState<number | null>(shift?.vehicle?.id ?? null);
  const [date, setDate] = useState(() =>
    toDateField(shift ? shift.scheduledStart : new Date(Date.now() + DAY_MS).toISOString()),
  );
  const [startTime, setStartTime] = useState(shift ? toTimeField(shift.scheduledStart) : '07:00');
  const [endTime, setEndTime] = useState(shift ? toTimeField(shift.scheduledEnd) : '15:00');
  const [errors, setErrors] = useState<Errors>({});

  const clear = (field: keyof Errors) =>
    setErrors((prev) => ({ ...prev, [field]: undefined, form: undefined }));

  const submit = () => {
    if (driverId === null || vehicleId === null) {
      setErrors({ form: 'Elige un conductor y un vehículo.' });
      return;
    }
    const window = shiftWindow(date, startTime, endTime);
    if (!window) {
      const next: Errors = {};
      if (!parseLocalDateTime(date, '00:00')) next.date = DATE_ERROR;
      if (!parseLocalDateTime('01/01/2000', startTime)) next.startTime = TIME_ERROR;
      if (!parseLocalDateTime('01/01/2000', endTime)) next.endTime = TIME_ERROR;
      setErrors(next);
      return;
    }
    setErrors({});

    const scheduledStart = window.start.toISOString();
    const scheduledEnd = window.end.toISOString();
    if (!shift) {
      onSubmit({ driverId, vehicleId, scheduledStart, scheduledEnd });
      return;
    }

    const changes: ShiftChanges = {};
    if (driverId !== shift.driver.id) changes.driverId = driverId;
    if (vehicleId !== shift.vehicle?.id) changes.vehicleId = vehicleId;
    if (Date.parse(scheduledStart) !== Date.parse(shift.scheduledStart)) changes.scheduledStart = scheduledStart;
    if (Date.parse(scheduledEnd) !== Date.parse(shift.scheduledEnd)) changes.scheduledEnd = scheduledEnd;
    if (Object.keys(changes).length === 0) {
      setErrors({ form: 'No hay cambios que guardar.' });
      return;
    }
    onSubmit(changes);
  };

  return (
    <View style={[styles.form, { borderColor: theme.border }]}>
      <Text role="heading" style={[Type.heading, { color: theme.text }]}>
        {shift ? `Editar turno de ${shift.driver.name}` : 'Crear turno'}
      </Text>

      <Text style={[Type.label, { color: theme.text }]}>Conductor</Text>
      <DriverPicker
        selected={driverId}
        onSelect={(id) => {
          setDriverId(id);
          clear('form');
        }}
        disabled={busy}
      />

      <Text style={[Type.label, { color: theme.text }]}>Vehículo</Text>
      <VehiclePicker
        selected={vehicleId}
        onSelect={(id) => {
          setVehicleId(id);
          clear('form');
        }}
        disabled={busy}
      />

      <TextField
        label="Fecha"
        help="dd/mm/aaaa"
        required
        value={date}
        onChangeText={(v) => {
          setDate(v);
          clear('date');
        }}
        error={errors.date}
        autoCorrect={false}
      />
      <TextField
        label="Hora de inicio"
        help="hh:mm"
        required
        value={startTime}
        onChangeText={(v) => {
          setStartTime(v);
          clear('startTime');
        }}
        error={errors.startTime}
        autoCorrect={false}
      />
      <TextField
        label="Hora de término"
        help="hh:mm. Si es antes de la hora de inicio, termina al día siguiente."
        required
        value={endTime}
        onChangeText={(v) => {
          setEndTime(v);
          clear('endTime');
        }}
        error={errors.endTime}
        autoCorrect={false}
      />

      {errors.form ? (
        <Banner variant="error" icon={BANNER_ICONS.error} title={errors.form} />
      ) : null}

      <Button
        label={shift ? 'Guardar cambios' : 'Crear turno'}
        loading={busy}
        loadingLabel="Guardando…"
        onPress={submit}
      />
      <Button label="Cancelar" variant="secondary" disabled={busy} onPress={onCancel} />
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: Spacing.three,
    borderWidth: Border.thin,
    borderRadius: Radius.lg,
    padding: Spacing.three,
  },
});
