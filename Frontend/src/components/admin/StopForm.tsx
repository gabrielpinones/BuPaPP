import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Banner, BANNER_ICONS, Button, TextField } from '@/components/ui';
import { Border, Radius, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { AdminStop, NewStop, StopChanges } from '@/services/admin/network';

import { outsideAntofagasta, parseCoordinate, stopErrors, type FieldErrors } from './networkRules';

type Errors = FieldErrors<'code' | 'name' | 'latitude' | 'longitude'> & { form?: string };

export function StopForm({
  stop,
  busy,
  onSubmit,
  onCancel,
}: {
  stop?: AdminStop;
  busy: boolean;
  onSubmit: (data: NewStop | StopChanges) => void;
  onCancel: () => void;
}) {
  const theme = useTheme();
  const [code, setCode] = useState('');
  const [name, setName] = useState(stop?.name ?? '');
  const [latitude, setLatitude] = useState(stop ? String(stop.latitude) : '');
  const [longitude, setLongitude] = useState(stop ? String(stop.longitude) : '');
  const [errors, setErrors] = useState<Errors>({});
  const [outsideWarned, setOutsideWarned] = useState(false);

  const clear = (field: keyof Errors) =>
    setErrors((prev) => ({ ...prev, [field]: undefined, form: undefined }));

  const submit = () => {
    const found = stopErrors({ code: stop ? undefined : code, name, latitude, longitude });
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    const lat = parseCoordinate(latitude, 'latitude');
    const lon = parseCoordinate(longitude, 'longitude');
    if (lat === null || lon === null) return;

    // Editar solo el nombre de un paradero ya fuera de la ciudad no debe pedir confirmación.
    const moved = !stop || lat !== stop.latitude || lon !== stop.longitude;
    if (moved && outsideAntofagasta(lat, lon) && !outsideWarned) {
      setOutsideWarned(true);
      return;
    }

    const data = { name: name.trim(), latitude: lat, longitude: lon };
    if (!stop) {
      onSubmit({ code: code.trim(), ...data });
      return;
    }

    const changes: StopChanges = {};
    if (data.name !== stop.name) changes.name = data.name;
    if (data.latitude !== stop.latitude) changes.latitude = data.latitude;
    if (data.longitude !== stop.longitude) changes.longitude = data.longitude;
    if (Object.keys(changes).length === 0) {
      setErrors({ form: 'No hay cambios que guardar.' });
      return;
    }
    onSubmit(changes);
  };

  return (
    <View style={[styles.form, { borderColor: theme.border }]}>
      <Text role="heading" aria-level={3} style={[Type.heading, { color: theme.text }]}>
        {stop ? `Editar paradero ${stop.code}` : 'Crear paradero'}
      </Text>

      {stop ? null : (
        <TextField
          label="Código"
          help="Hasta 10 caracteres."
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
        required
        value={name}
        onChangeText={(v) => {
          setName(v);
          clear('name');
        }}
        error={errors.name}
      />
      <TextField
        label="Latitud"
        help="Grados decimales, por ejemplo -23.6509."
        required
        value={latitude}
        onChangeText={(v) => {
          setLatitude(v);
          setOutsideWarned(false);
          clear('latitude');
        }}
        error={errors.latitude}
        keyboardType="numbers-and-punctuation"
        autoCorrect={false}
      />
      <TextField
        label="Longitud"
        help="Grados decimales, por ejemplo -70.3975."
        required
        value={longitude}
        onChangeText={(v) => {
          setLongitude(v);
          setOutsideWarned(false);
          clear('longitude');
        }}
        error={errors.longitude}
        keyboardType="numbers-and-punctuation"
        autoCorrect={false}
      />

      {outsideWarned ? (
        <Banner
          variant="stale"
          icon={BANNER_ICONS.stale}
          title="El punto queda fuera de Antofagasta. Revisa el signo y el orden de latitud y longitud; si está bien, vuelve a guardar."
        />
      ) : null}
      {errors.form ? (
        <Banner variant="error" icon={BANNER_ICONS.error} title={errors.form} />
      ) : null}

      <Button
        label={stop ? 'Guardar cambios' : 'Crear paradero'}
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
