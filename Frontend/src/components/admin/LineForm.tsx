import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Banner, BANNER_ICONS, Button, TextField } from '@/components/ui';
import { Border, Radius, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { AdminLine, LineChanges, NewLine } from '@/services/admin/network';

import { lineErrors, normalizeColor, type FieldErrors } from './networkRules';

type Errors = FieldErrors<'code' | 'name' | 'color'> & { form?: string };

const SWATCH = 24;

export function LineForm({
  line,
  busy,
  onSubmit,
  onCancel,
}: {
  line?: AdminLine;
  busy: boolean;
  onSubmit: (data: NewLine | LineChanges) => void;
  onCancel: () => void;
}) {
  const theme = useTheme();
  const [code, setCode] = useState('');
  const [name, setName] = useState(line?.name ?? '');
  const [color, setColor] = useState(line?.color ?? '');
  const [errors, setErrors] = useState<Errors>({});

  const clear = (field: keyof Errors) =>
    setErrors((prev) => ({ ...prev, [field]: undefined, form: undefined }));

  const colorValid = !lineErrors({ name: 'xx', color }).color;

  const submit = () => {
    const found = lineErrors({ code: line ? undefined : code, name, color });
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    const data = { name: name.trim(), color: normalizeColor(color) };
    if (!line) {
      onSubmit({ code: code.trim(), ...data });
      return;
    }

    const changes: LineChanges = {};
    if (data.name !== line.name) changes.name = data.name;
    if (data.color !== normalizeColor(line.color)) changes.color = data.color;
    if (Object.keys(changes).length === 0) {
      setErrors({ form: 'No hay cambios que guardar.' });
      return;
    }
    onSubmit(changes);
  };

  return (
    <View style={[styles.form, { borderColor: theme.border }]}>
      <Text role="heading" aria-level={3} style={[Type.heading, { color: theme.text }]}>
        {line ? `Editar línea ${line.code}` : 'Crear línea'}
      </Text>

      {line ? null : (
        <TextField
          label="Código"
          help="Hasta 10 caracteres, por ejemplo 104."
          required
          value={code}
          onChangeText={(v) => {
            setCode(v);
            clear('code');
          }}
          error={errors.code}
          autoCapitalize="characters"
          autoCorrect={false}
        />
      )}
      <TextField
        label="Nombre"
        help="Por ejemplo, Línea 104 · Centro–Coviefi."
        required
        value={name}
        onChangeText={(v) => {
          setName(v);
          clear('name');
        }}
        error={errors.name}
      />
      <TextField
        label="Color"
        help="Hexadecimal de 6 dígitos, por ejemplo #E53935."
        required
        value={color}
        onChangeText={(v) => {
          setColor(v);
          clear('color');
        }}
        error={errors.color}
        autoCapitalize="characters"
        autoCorrect={false}
      />
      {colorValid ? (
        <View
          accessibilityLabel="Muestra del color"
          style={[
            styles.swatch,
            { backgroundColor: normalizeColor(color), borderColor: theme.border },
          ]}
        />
      ) : null}

      {errors.form ? (
        <Banner variant="error" icon={BANNER_ICONS.error} title={errors.form} />
      ) : null}

      <Button
        label={line ? 'Guardar cambios' : 'Crear línea'}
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
  swatch: {
    width: SWATCH,
    height: SWATCH,
    borderWidth: Border.thin,
  },
});
