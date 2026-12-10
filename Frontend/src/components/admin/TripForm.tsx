import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Banner, BANNER_ICONS, Button, TextField } from '@/components/ui';
import { Border, Radius, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { AdminShift, NewTrip, TripBrief, TripChanges } from '@/services/admin/shifts';

import { RoutePicker } from './RoutePicker';
import { toTimeField, tripStartWithin } from './shiftRules';

const TIME_FORMAT = /^([01]?\d|2[0-3]):[0-5]\d$/;
const POSITIVE_INTEGER = /^\d+$/;

interface Errors {
  form?: string;
  start?: string;
  sequence?: string;
}

export function TripForm({
  shift,
  trip,
  busy,
  onSubmit,
  onCancel,
}: {
  shift: AdminShift;
  trip?: TripBrief;
  busy: boolean;
  onSubmit: (data: NewTrip | TripChanges) => void;
  onCancel: () => void;
}) {
  const theme = useTheme();
  const [routeId, setRouteId] = useState<number | null>(trip?.routeId ?? null);
  const [time, setTime] = useState(trip ? toTimeField(trip.scheduledStart) : '');
  const [order, setOrder] = useState(trip ? String(trip.sequence) : '');
  const [errors, setErrors] = useState<Errors>({});

  const clear = (field: keyof Errors) =>
    setErrors((prev) => ({ ...prev, [field]: undefined, form: undefined }));

  const submit = () => {
    const found: Errors = {};
    if (routeId === null) found.form = 'Elige la línea y el sentido.';

    const start = TIME_FORMAT.test(time.trim()) ? tripStartWithin(shift, time) : null;
    if (!TIME_FORMAT.test(time.trim())) found.start = 'Escribe la hora como hh:mm.';
    else if (!start) found.start = 'La hora debe caer dentro del turno.';

    const orderText = order.trim();
    const sequence = Number(orderText);
    if (orderText && !(POSITIVE_INTEGER.test(orderText) && sequence >= 1)) {
      found.sequence = 'El orden debe ser un número entero mayor que cero.';
    }

    setErrors(found);
    if (routeId === null || !start || found.sequence) return;

    if (!trip) {
      onSubmit({
        routeId,
        scheduledStart: start.toISOString(),
        ...(orderText ? { sequence } : {}),
      });
      return;
    }

    const changes: TripChanges = {};
    if (routeId !== trip.routeId) changes.routeId = routeId;
    if (start.getTime() !== new Date(trip.scheduledStart).getTime()) {
      changes.scheduledStart = start.toISOString();
    }
    if (orderText && sequence !== trip.sequence) changes.sequence = sequence;
    if (Object.keys(changes).length === 0) {
      setErrors({ form: 'No hay cambios que guardar.' });
      return;
    }
    onSubmit(changes);
  };

  const window = `de ${toTimeField(shift.scheduledStart)} a ${toTimeField(shift.scheduledEnd)}`;

  return (
    <View style={[styles.form, { borderColor: theme.border }]}>
      <Text role="heading" style={[Type.heading, { color: theme.text }]}>
        {trip ? `Editar viaje ${trip.sequence}` : 'Agregar viaje'}
      </Text>

      <RoutePicker
        selected={routeId}
        disabled={busy}
        onSelect={(id) => {
          setRouteId(id);
          clear('form');
        }}
      />
      <TextField
        label="Hora de inicio"
        help={`hh:mm, dentro del turno ${window}`}
        required
        value={time}
        onChangeText={(v) => {
          setTime(v);
          clear('start');
        }}
        error={errors.start}
        keyboardType="numbers-and-punctuation"
        autoCorrect={false}
      />
      <TextField
        label="Orden"
        help="Opcional. Por defecto va al final."
        value={order}
        onChangeText={(v) => {
          setOrder(v);
          clear('sequence');
        }}
        error={errors.sequence}
        keyboardType="number-pad"
      />

      {errors.form ? (
        <Banner variant="error" icon={BANNER_ICONS.error} title={errors.form} />
      ) : null}

      <Button
        label={trip ? 'Guardar cambios' : 'Agregar viaje'}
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
