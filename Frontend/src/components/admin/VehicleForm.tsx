import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Banner, BANNER_ICONS, Button, TextField } from '@/components/ui';
import { Border, Radius, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { VehicleRow } from '@/services/admin';
import type { NewVehicle, VehicleChanges } from '@/services/admin/vehicles';

import {
  CAPACITY_MAX,
  normalizePlate,
  validateVehicleForm,
  type VehicleFormErrors,
} from './vehicleRules';

type Errors = VehicleFormErrors & { form?: string };

export function VehicleForm({
  vehicle,
  busy,
  onSubmit,
  onCancel,
}: {
  vehicle?: VehicleRow;
  busy: boolean;
  onSubmit: (data: NewVehicle | VehicleChanges) => void;
  onCancel: () => void;
}) {
  const theme = useTheme();
  const [identifier, setIdentifier] = useState(vehicle?.identifier ?? '');
  const [licensePlate, setLicensePlate] = useState(vehicle?.licensePlate ?? '');
  const [capacity, setCapacity] = useState(vehicle ? String(vehicle.capacity) : '');
  const [errors, setErrors] = useState<Errors>({});

  const clear = (field: keyof Errors) =>
    setErrors((prev) => ({ ...prev, [field]: undefined, form: undefined }));

  const submit = () => {
    const found = validateVehicleForm({ identifier, licensePlate, capacity });
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    const data: NewVehicle = {
      identifier: identifier.trim(),
      licensePlate: licensePlate.trim(),
      capacity: Number(capacity.trim()),
    };
    if (!vehicle) {
      onSubmit(data);
      return;
    }

    const changes: VehicleChanges = {};
    if (data.identifier !== vehicle.identifier) changes.identifier = data.identifier;
    if (normalizePlate(data.licensePlate) !== normalizePlate(vehicle.licensePlate))
      changes.licensePlate = data.licensePlate;
    if (data.capacity !== vehicle.capacity) changes.capacity = data.capacity;
    if (Object.keys(changes).length === 0) {
      setErrors({ form: 'No hay cambios que guardar.' });
      return;
    }
    onSubmit(changes);
  };

  return (
    <View style={[styles.form, { borderColor: theme.border }]}>
      <Text role="heading" style={[Type.heading, { color: theme.text }]}>
        {vehicle ? `Editar ${vehicle.identifier}` : 'Agregar vehículo'}
      </Text>

      <TextField
        label="Número interno"
        help="Por ejemplo, V07."
        required
        value={identifier}
        onChangeText={(v) => {
          setIdentifier(v);
          clear('identifier');
        }}
        error={errors.identifier}
        autoCapitalize="characters"
        autoCorrect={false}
      />
      <TextField
        label="Patente"
        required
        value={licensePlate}
        onChangeText={(v) => {
          setLicensePlate(v);
          clear('licensePlate');
        }}
        error={errors.licensePlate}
        autoCapitalize="characters"
        autoCorrect={false}
      />
      <TextField
        label="Capacidad"
        help={`Pasajeros, de 1 a ${CAPACITY_MAX}.`}
        required
        value={capacity}
        onChangeText={(v) => {
          setCapacity(v);
          clear('capacity');
        }}
        error={errors.capacity}
        keyboardType="number-pad"
      />

      {errors.form ? (
        <Banner variant="error" icon={BANNER_ICONS.error} title={errors.form} />
      ) : null}

      <Button
        label={vehicle ? 'Guardar cambios' : 'Crear vehículo'}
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
