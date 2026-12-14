import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Banner, BANNER_ICONS, Button, TextField } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/services/api';
import { getShiftDetail, setJustification, type Shift } from '@/services/driverService';

import {
  JUSTIFICATION_MAX_LENGTH,
  justificationDeadline,
  validateJustification,
} from './justification';

const deadlineFormat = new Intl.DateTimeFormat('es-CL', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

type Saved = { kind: 'ok' } | { kind: 'error'; message: string };

export function JustificationForm({ shift, onSaved }: { shift: Shift; onSaved: () => void }) {
  const theme = useTheme();
  const [loaded, setLoaded] = useState<{ text: string } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // null mientras el conductor no escribe: se muestra la justificación ya guardada.
  const [edited, setEdited] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [result, setResult] = useState<Saved | null>(null);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);

  useEffect(() => {
    let active = true;
    getShiftDetail(shift.id)
      .then((detail) => {
        if (active) setLoaded({ text: detail.justification ?? '' });
      })
      .catch((e: unknown) => {
        if (active) setLoadError(e instanceof ApiError ? e.message : 'No pudimos cargar el turno.');
      });
    return () => {
      active = false;
    };
  }, [shift.id]);

  if (loadError) {
    return <Banner variant="error" icon={BANNER_ICONS.error} title={loadError} />;
  }
  if (!loaded) {
    return <Text style={[Type.body, { color: theme.textSecondary }]}>Cargando…</Text>;
  }

  const value = edited ?? loaded.text;

  async function save() {
    if (submitting.current) return;
    const invalid = validateJustification(value);
    setFieldError(invalid ?? undefined);
    if (invalid) return;
    submitting.current = true;
    setSaving(true);
    setResult(null);
    try {
      await setJustification(shift.id, value.trim());
      setResult({ kind: 'ok' });
      onSaved();
    } catch (e) {
      const message =
        e instanceof ApiError && e.code === 'JUSTIFICATION_WINDOW_CLOSED'
          ? 'El plazo de 24 horas para justificar este turno ya venció.'
          : e instanceof ApiError
            ? e.message
            : 'No pudimos guardar la justificación.';
      setResult({ kind: 'error', message });
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <View style={styles.form}>
      <TextField
        label="Motivo del atraso"
        help={`Hasta ${JUSTIFICATION_MAX_LENGTH} caracteres. Plazo para editarlo: ${deadlineFormat.format(justificationDeadline(shift))}`}
        multiline
        value={value}
        onChangeText={(text) => {
          setEdited(text);
          setFieldError(undefined);
        }}
        error={fieldError}
        editable={!saving}
      />
      <Text style={[Type.caption, styles.counter, { color: theme.textSecondary }]}>
        {value.length}/{JUSTIFICATION_MAX_LENGTH}
      </Text>
      {result?.kind === 'ok' ? (
        <Banner variant="success" icon={BANNER_ICONS.success} title="Justificación guardada." />
      ) : null}
      {result?.kind === 'error' ? (
        <Banner variant="error" icon={BANNER_ICONS.error} title={result.message} />
      ) : null}
      <Button label="Guardar justificación" loadingLabel="Guardando…" loading={saving} onPress={save} />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing.two },
  counter: { textAlign: 'right' },
});
