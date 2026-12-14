import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, TextField } from '@/components/ui';
import { Border, Radius, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { AdminLine, LineSuspension } from '@/services/admin/network';

import { parseLocalDateTime } from './shiftRules';

type Errors = { reason?: string; date?: string; time?: string };

const DATE_ERROR = 'Escribe la fecha como dd/mm/aaaa.';
const TIME_ERROR = 'Escribe la hora como hh:mm.';
const DEFAULT_TIME = '08:00';

export function SuspendLineForm({
  line,
  busy,
  onSubmit,
  onCancel,
}: {
  line: AdminLine;
  busy: boolean;
  onSubmit: (data: LineSuspension) => void;
  onCancel: () => void;
}) {
  const theme = useTheme();
  const [reason, setReason] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [errors, setErrors] = useState<Errors>({});

  const clear = (field: keyof Errors) => setErrors((prev) => ({ ...prev, [field]: undefined }));

  const submit = () => {
    const next: Errors = {};
    const trimmedReason = reason.trim();
    if (trimmedReason.length < 3 || trimmedReason.length > 200) {
      next.reason = 'El motivo debe tener entre 3 y 200 caracteres.';
    }

    let resumeAt: Date | null = null;
    if (!date.trim() && time.trim()) {
      next.date = 'Escribe también la fecha.';
    } else if (date.trim()) {
      resumeAt = parseLocalDateTime(date, time.trim() || DEFAULT_TIME);
      if (!resumeAt) {
        if (!parseLocalDateTime(date, '00:00')) next.date = DATE_ERROR;
        if (!parseLocalDateTime('01/01/2000', time.trim() || DEFAULT_TIME)) next.time = TIME_ERROR;
      } else if (resumeAt.getTime() <= Date.now()) {
        next.date = 'La reanudación estimada debe ser futura.';
      }
    }

    setErrors(next);
    if (Object.keys(next).length > 0) return;

    onSubmit(
      resumeAt
        ? { reason: trimmedReason, expectedResumeAt: resumeAt.toISOString() }
        : { reason: trimmedReason },
    );
  };

  return (
    <View style={[styles.form, { borderColor: theme.border }]}>
      <Text role="heading" aria-level={3} style={[Type.heading, { color: theme.text }]}>
        {`Suspender línea ${line.code}`}
      </Text>
      <Text style={[Type.body, { color: theme.text }]}>
        Quienes la tienen en favoritos recibirán un aviso con el motivo.
      </Text>

      <TextField
        label="Motivo"
        required
        value={reason}
        onChangeText={(v) => {
          setReason(v);
          clear('reason');
        }}
        error={errors.reason}
        multiline
        maxLength={200}
      />
      <TextField
        label="Fecha estimada de reanudación"
        help="dd/mm/aaaa"
        value={date}
        onChangeText={(v) => {
          setDate(v);
          clear('date');
        }}
        error={errors.date}
        autoCorrect={false}
      />
      <TextField
        label="Hora estimada"
        help="hh:mm. Si escribes fecha y no hora, se usa 08:00."
        value={time}
        onChangeText={(v) => {
          setTime(v);
          clear('time');
        }}
        error={errors.time}
        autoCorrect={false}
      />

      <Button
        label="Suspender línea"
        destructive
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
