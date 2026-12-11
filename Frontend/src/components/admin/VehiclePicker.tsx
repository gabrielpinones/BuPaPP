import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ChoiceChip } from '@/components/driver/ChoiceChip';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { VehicleRow } from '@/services/admin';
import { api, fetchAllPages, qs, type Paged } from '@/services/api';

import { vehicleOptions } from './pickerRules';

type Load = { status: 'loading' } | { status: 'error' } | { status: 'ready'; rows: VehicleRow[] };

export function VehiclePicker({
  selected,
  onSelect,
  exclude,
  disabled,
}: {
  selected: number | null;
  onSelect: (vehicleId: number) => void;
  exclude?: number;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const [load, setLoad] = useState<Load>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    fetchAllPages((page) =>
      api.get<Paged<VehicleRow>>(`/admin/vehicles${qs({ isEnabled: 'true', pageSize: 100, page })}`),
    )
      .then((rows) => {
        if (active) setLoad({ status: 'ready', rows });
      })
      .catch(() => {
        if (active) setLoad({ status: 'error' });
      });
    return () => {
      active = false;
    };
  }, []);

  if (load.status === 'loading')
    return <Text style={[Type.body, { color: theme.textSecondary }]}>Cargando vehículos…</Text>;
  if (load.status === 'error')
    return <Text style={[Type.body, { color: theme.error }]}>No se pudo cargar la lista de vehículos.</Text>;

  const options = vehicleOptions(load.rows, selected, exclude);
  if (options.length === 0)
    return <Text style={[Type.body, { color: theme.textSecondary }]}>No hay vehículos operativos disponibles.</Text>;

  return (
    <View
      role="radiogroup"
      accessibilityLabel="Vehículo"
      pointerEvents={disabled ? 'none' : 'auto'}
      style={[styles.group, disabled && styles.disabled]}
    >
      {options.map((o) => (
        <ChoiceChip
          key={o.id}
          label={o.label}
          selected={selected === o.id}
          onPress={() => onSelect(o.id)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.two },
  disabled: { opacity: 0.5 },
});
