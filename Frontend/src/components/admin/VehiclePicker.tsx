import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ChoiceChip } from '@/components/driver/ChoiceChip';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { VehicleRow } from '@/services/admin';
import { api, qs, type Paged } from '@/services/api';

type Load = { status: 'loading' } | { status: 'error' } | { status: 'ready'; vehicles: VehicleRow[] };

// El backend rechaza asignar vehículos en mantención o fuera de servicio.
const ASSIGNABLE = ['OPERATIONAL', 'OPERATIONAL_WITH_OBSERVATIONS'];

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
    api
      .get<Paged<VehicleRow>>(`/admin/vehicles${qs({ isEnabled: 'true', pageSize: 100 })}`)
      .then((res) => {
        if (active) setLoad({ status: 'ready', vehicles: res.items.filter((v) => ASSIGNABLE.includes(v.status)) });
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

  const vehicles = load.vehicles.filter((v) => v.id !== exclude);
  if (vehicles.length === 0)
    return <Text style={[Type.body, { color: theme.textSecondary }]}>No hay vehículos operativos disponibles.</Text>;

  return (
    <View
      role="radiogroup"
      accessibilityLabel="Vehículo"
      pointerEvents={disabled ? 'none' : 'auto'}
      style={[styles.group, disabled && styles.disabled]}
    >
      {vehicles.map((v) => (
        <ChoiceChip
          key={v.id}
          label={`${v.identifier} · ${v.licensePlate}`}
          selected={selected === v.id}
          onPress={() => onSelect(v.id)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.two },
  disabled: { opacity: 0.5 },
});
