import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Banner, BANNER_ICONS, Button, TextField } from '@/components/ui';
import { Border, Radius, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { AdminStop, NewRoute, RouteChanges } from '@/services/admin/network';
import type { LineRoute, RouteDirection } from '@/services/networkService';

import { ChoiceChip } from '../driver/ChoiceChip';
import {
  addStop,
  DAY_NAMES,
  MAX_ROUTE_STOPS,
  moveStop,
  removeStop,
  routeStopsError,
  sameSchedules,
  sameStops,
  scheduleDays,
  scheduleErrors,
  toSchedules,
  type ScheduleDay,
  type ScheduleDayErrors,
} from './networkRules';

type Errors = { stops?: string; days: Record<number, ScheduleDayErrors>; form?: string };

const NO_ERRORS: Errors = { days: {} };
const DIRECTION_LABEL: Record<RouteDirection, string> = { OUTBOUND: 'Ida', INBOUND: 'Vuelta' };

const MAX_SUGGESTIONS = 12;

const searchKey = (text: string) =>
  text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const stopLabel = (stop: { code: string; name: string }) => `${stop.code} · ${stop.name}`;

export function RouteEditor({
  lineId,
  lineCode,
  route,
  freeDirections,
  stops,
  busy,
  onSubmit,
  onCancel,
}: {
  lineId: number;
  lineCode: string;
  route?: LineRoute;
  freeDirections: RouteDirection[];
  stops: AdminStop[];
  busy: boolean;
  onSubmit: (data: NewRoute | RouteChanges) => void;
  onCancel: () => void;
}) {
  const theme = useTheme();
  const [direction, setDirection] = useState<RouteDirection | undefined>(freeDirections[0]);
  const [originalIds] = useState<number[]>(() =>
    (route?.stops ?? [])
      .toSorted((a, b) => a.stopOrder - b.stopOrder)
      .flatMap((entry) => (entry.stop ? [entry.stop.id] : [])),
  );
  const [stopIds, setStopIds] = useState<number[]>(originalIds);
  const [days, setDays] = useState<ScheduleDay[]>(() => scheduleDays(route?.schedules ?? []));
  const [errors, setErrors] = useState<Errors>(NO_ERRORS);
  const [query, setQuery] = useState('');

  const catalog = new Map<number, { code: string; name: string; isActive: boolean }>();
  for (const entry of route?.stops ?? []) {
    if (entry.stop) catalog.set(entry.stop.id, entry.stop);
  }
  for (const stop of stops) catalog.set(stop.id, stop);

  const full = stopIds.length >= MAX_ROUTE_STOPS;
  const available = stops.filter((s) => s.isActive && !stopIds.includes(s.id));
  const needle = searchKey(query.trim());
  const matching = needle
    ? available.filter((s) => searchKey(`${s.code} ${s.name}`).includes(needle))
    : available;
  const suggestions = matching.slice(0, MAX_SUGGESTIONS);
  const firstEnabled = days.find((d) => d.enabled)?.dayOfWeek;

  const clearStops = () => setErrors((prev) => ({ ...prev, stops: undefined, form: undefined }));
  const changeStops = (next: number[]) => {
    setStopIds(next);
    clearStops();
  };

  const changeDay = (dayOfWeek: number, patch: Partial<ScheduleDay>) => {
    setDays((prev) => prev.map((d) => (d.dayOfWeek === dayOfWeek ? { ...d, ...patch } : d)));
    setErrors((prev) => {
      const { [dayOfWeek]: _cleared, ...rest } = prev.days;
      return { ...prev, days: rest, form: undefined };
    });
  };

  const submit = () => {
    const found: Errors = {
      stops: routeStopsError(stopIds) ?? undefined,
      days: scheduleErrors(days),
    };
    if (!route && !days.some((d) => d.enabled)) found.form = 'Elige al menos un día de operación.';
    if (!route && !direction) found.form = 'La línea ya tiene recorrido de ida y de vuelta.';
    setErrors(found);
    if (found.stops || found.form || Object.keys(found.days).length > 0) return;

    const schedules = toSchedules(days);
    if (!route) {
      if (!direction) return;
      onSubmit({
        lineId,
        direction,
        stops: stopIds.map((stopId) => ({ stopId })),
        schedules,
      });
      return;
    }

    const changes: RouteChanges = {};
    if (!sameStops(stopIds, originalIds)) changes.stops = stopIds.map((stopId) => ({ stopId }));
    if (!sameSchedules(schedules, route.schedules)) changes.schedules = schedules;
    if (Object.keys(changes).length === 0) {
      setErrors({ days: {}, form: 'No hay cambios que guardar.' });
      return;
    }
    onSubmit(changes);
  };

  const title = route
    ? `Editar ${DIRECTION_LABEL[route.direction]} de la línea ${lineCode}`
    : `Agregar recorrido a la línea ${lineCode}`;

  return (
    <View style={[styles.form, { borderColor: theme.border }]}>
      <Text role="heading" aria-level={3} style={[Type.heading, { color: theme.text }]}>
        {title}
      </Text>

      {!route && (
        <>
          <Text style={[Type.label, { color: theme.text }]}>Sentido</Text>
          <View role="radiogroup" accessibilityLabel="Sentido" style={styles.chips}>
            {freeDirections.map((d) => (
              <ChoiceChip
                key={d}
                label={DIRECTION_LABEL[d]}
                selected={direction === d}
                onPress={() => {
                  setDirection(d);
                  setErrors((prev) => ({ ...prev, form: undefined }));
                }}
              />
            ))}
          </View>
        </>
      )}

      <Text style={[Type.label, { color: theme.text }]}>Paraderos en orden</Text>
      {stopIds.length === 0 ? (
        <Text style={[Type.body, { color: theme.textSecondary }]}>Aún no hay paraderos.</Text>
      ) : (
        stopIds.map((id, index) => {
          const stop = catalog.get(id);
          const name = stop ? stopLabel(stop) : `Paradero ${id}`;
          const code = stop?.code ?? `${id}`;
          return (
            <View key={id} style={styles.stopRow}>
              <Text style={[Type.body, { color: theme.text }]}>
                {`${index + 1}. ${name}`}
                {stop && !stop.isActive ? ' (desactivado)' : ''}
              </Text>
              <View style={styles.rowActions}>
                <Button
                  label={`Subir ${code}`}
                  variant="secondary"
                  fullWidth={false}
                  disabled={busy || index === 0}
                  onPress={() => changeStops(moveStop(stopIds, index, -1))}
                />
                <Button
                  label={`Bajar ${code}`}
                  variant="secondary"
                  fullWidth={false}
                  disabled={busy || index === stopIds.length - 1}
                  onPress={() => changeStops(moveStop(stopIds, index, 1))}
                />
                <Button
                  label={`Quitar ${code}`}
                  variant="secondary"
                  fullWidth={false}
                  disabled={busy}
                  onPress={() => changeStops(removeStop(stopIds, index))}
                />
              </View>
            </View>
          );
        })
      )}
      {errors.stops ? <Banner variant="error" icon={BANNER_ICONS.error} title={errors.stops} /> : null}

      <Text style={[Type.label, { color: theme.text }]}>Agregar paradero</Text>
      {full ? (
        <Text style={[Type.body, { color: theme.textSecondary }]}>
          {`Máximo ${MAX_ROUTE_STOPS} paraderos.`}
        </Text>
      ) : available.length === 0 ? (
        <Text style={[Type.body, { color: theme.textSecondary }]}>No quedan paraderos activos por agregar.</Text>
      ) : (
        <>
          <TextField
            label="Buscar paradero para agregar"
            help="Código o nombre"
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
          />
          {matching.length === 0 ? (
            <Text style={[Type.body, { color: theme.textSecondary }]}>Ningún paradero coincide.</Text>
          ) : (
            <View role="group" accessibilityLabel="Agregar paradero" style={styles.chips}>
              {suggestions.map((s) => (
                <Button
                  key={s.id}
                  label={`Agregar ${stopLabel(s)}`}
                  variant="secondary"
                  fullWidth={false}
                  disabled={busy}
                  onPress={() => changeStops(addStop(stopIds, s.id))}
                />
              ))}
            </View>
          )}
          {matching.length > MAX_SUGGESTIONS ? (
            <Text style={[Type.body, { color: theme.textSecondary }]}>
              Escribe para ver más paraderos.
            </Text>
          ) : null}
        </>
      )}

      <Text style={[Type.label, { color: theme.text }]}>Horario semanal</Text>
      {days.map((day) => {
        const dayName = DAY_NAMES[day.dayOfWeek];
        const field = dayName.toLowerCase();
        return (
          <View key={day.dayOfWeek} role="group" accessibilityLabel={dayName} style={styles.day}>
            <Text style={[Type.bodyStrong, { color: theme.text }]}>{dayName}</Text>
            <View style={styles.chips}>
              <ChoiceChip
                role="checkbox"
                label={`Opera el ${field}`}
                selected={day.enabled}
                onPress={() => changeDay(day.dayOfWeek, { enabled: !day.enabled })}
              />
            </View>
            {day.enabled && (
              <>
                <TextField
                  label={`Inicio ${field}`}
                  help={day.dayOfWeek === firstEnabled ? 'hh:mm' : undefined}
                  value={day.startTime}
                  onChangeText={(v) => changeDay(day.dayOfWeek, { startTime: v })}
                  error={errors.days[day.dayOfWeek]?.start}
                  keyboardType="numbers-and-punctuation"
                  autoCorrect={false}
                />
                <TextField
                  label={`Término ${field}`}
                  value={day.endTime}
                  onChangeText={(v) => changeDay(day.dayOfWeek, { endTime: v })}
                  error={errors.days[day.dayOfWeek]?.end}
                  keyboardType="numbers-and-punctuation"
                  autoCorrect={false}
                />
              </>
            )}
          </View>
        );
      })}

      {route && !sameStops(stopIds, originalIds) ? (
        <Text style={[Type.body, { color: theme.textSecondary }]}>
          Al cambiar los paraderos el trazado se vuelve a calcular.
        </Text>
      ) : null}

      {errors.form ? <Banner variant="error" icon={BANNER_ICONS.error} title={errors.form} /> : null}

      <Button
        label={route ? 'Guardar cambios' : 'Agregar recorrido'}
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  stopRow: { gap: Spacing.two },
  rowActions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  day: { gap: Spacing.two },
});
