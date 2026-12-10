import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ChoiceChip } from '@/components/driver/ChoiceChip';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { listDrivers, type DriverRow } from '@/services/admin/drivers';

type Load = { status: 'loading' } | { status: 'error' } | { status: 'ready'; drivers: DriverRow[] };

export function DriverPicker({
  selected,
  onSelect,
  disabled,
}: {
  selected: number | null;
  onSelect: (driverId: number) => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const [load, setLoad] = useState<Load>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    listDrivers()
      .then((res) => {
        if (!active) return;
        const drivers = res.items
          .filter((d) => d.accountStatus !== 'DISABLED')
          .sort((a, b) => a.name.localeCompare(b.name, 'es'));
        setLoad({ status: 'ready', drivers });
      })
      .catch(() => {
        if (active) setLoad({ status: 'error' });
      });
    return () => {
      active = false;
    };
  }, []);

  if (load.status === 'loading')
    return <Text style={[Type.body, { color: theme.textSecondary }]}>Cargando conductores…</Text>;
  if (load.status === 'error')
    return <Text style={[Type.body, { color: theme.error }]}>No se pudo cargar la lista de conductores.</Text>;
  if (load.drivers.length === 0)
    return <Text style={[Type.body, { color: theme.textSecondary }]}>No hay conductores habilitados.</Text>;

  return (
    <View
      role="radiogroup"
      accessibilityLabel="Conductor"
      pointerEvents={disabled ? 'none' : 'auto'}
      style={[styles.group, disabled && styles.disabled]}
    >
      {load.drivers.map((d) => (
        <ChoiceChip
          key={d.driverId}
          label={d.name}
          selected={selected === d.driverId}
          onPress={() => onSelect(d.driverId)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.two },
  disabled: { opacity: 0.5 },
});
