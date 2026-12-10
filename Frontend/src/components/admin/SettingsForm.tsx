import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Banner, BANNER_ICONS, Button, TextField } from '@/components/ui';
import { Border, Radius, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type {
  OperationSettingsRecord,
  SettingsField,
  SettingsValues,
} from '@/services/admin/settings';

import {
  settingsChanges,
  settingsErrors,
  settingsToForm,
  type SettingsForm as FormValues,
} from './settingsRules';

export function SettingsForm({
  current,
  busy,
  onSubmit,
  onCancel,
  serverErrors,
}: {
  current: OperationSettingsRecord;
  busy: boolean;
  onSubmit: (changes: Partial<SettingsValues>) => void;
  onCancel: () => void;
  serverErrors?: Partial<Record<SettingsField, string>>;
}) {
  const theme = useTheme();
  const [form, setForm] = useState<FormValues>(() => settingsToForm(current));
  const [attempted, setAttempted] = useState(false);
  const [noChanges, setNoChanges] = useState(false);

  const [editedSinceServerError, setEditedSinceServerError] = useState<SettingsField[]>([]);
  const [trackedServerErrors, setTrackedServerErrors] = useState(serverErrors);
  if (trackedServerErrors !== serverErrors) {
    setTrackedServerErrors(serverErrors);
    setEditedSinceServerError([]);
  }

  // Los errores se recalculan al escribir, pero solo se muestran tras el primer intento.
  const errors = attempted ? settingsErrors(form) : {};

  const errorOf = (field: SettingsField) =>
    errors[field] ??
    (editedSinceServerError.includes(field) ? undefined : serverErrors?.[field]);

  const set = (field: SettingsField) => (value: string) => {
    setEditedSinceServerError((prev) => (prev.includes(field) ? prev : [...prev, field]));
    setForm((prev) => ({ ...prev, [field]: value }));
    setNoChanges(false);
  };

  const submit = () => {
    setAttempted(true);
    if (Object.keys(settingsErrors(form)).length > 0) return;
    const changes = settingsChanges(form, current);
    if (Object.keys(changes).length === 0) {
      setNoChanges(true);
      return;
    }
    onSubmit(changes);
  };

  return (
    <View style={[styles.form, { borderColor: theme.border }]}>
      <Text role="heading" aria-level={3} style={[Type.heading, { color: theme.text }]}>
        Editar parámetros de operación
      </Text>

      <TextField
        label="Tolerancia de atrasos (min)"
        help="Inicios con hasta este atraso cuentan como puntuales."
        value={form.toleranceMinutes}
        onChangeText={set('toleranceMinutes')}
        autoFocus
        error={errorOf('toleranceMinutes')}
        keyboardType="number-pad"
      />
      <TextField
        label="Ubicación atrasada desde (s)"
        help="Desde aquí el vehículo se marca con ubicación atrasada."
        value={form.staleLocationSeconds}
        onChangeText={set('staleLocationSeconds')}
        error={errorOf('staleLocationSeconds')}
        keyboardType="number-pad"
      />
      <TextField
        label="Ubicación perdida desde (s)"
        help="Desde aquí se considera sin señal. Debe ser mayor que la atrasada."
        value={form.lostLocationSeconds}
        onChangeText={set('lostLocationSeconds')}
        error={errorOf('lostLocationSeconds')}
        keyboardType="number-pad"
      />

      {noChanges ? (
        <Banner variant="error" icon={BANNER_ICONS.error} title="No hay cambios que guardar." />
      ) : null}

      <Button
        label="Guardar parámetros"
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
