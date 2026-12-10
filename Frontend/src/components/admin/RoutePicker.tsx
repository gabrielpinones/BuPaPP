import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ChoiceChip } from '@/components/driver/ChoiceChip';
import { Banner, BANNER_ICONS } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { listLines } from '@/services/admin';
import { getLine, type RouteDirection } from '@/services/networkService';

interface OfferedRoute {
  id: number;
  direction: RouteDirection;
}

interface OfferedLine {
  id: number;
  code: string;
  name: string;
  routes: OfferedRoute[];
}

type Load = { status: 'loading' } | { status: 'error' } | { status: 'ready'; lines: OfferedLine[] };

const DIRECTION_LABEL: Record<RouteDirection, string> = { OUTBOUND: 'Ida', INBOUND: 'Vuelta' };
const DIRECTION_ORDER: RouteDirection[] = ['OUTBOUND', 'INBOUND'];

async function loadOfferedLines(): Promise<OfferedLine[]> {
  const rows = await listLines();
  const details = await Promise.all(rows.map((row) => getLine(row.id)));
  return details
    .map((line) => ({
      id: line.id,
      code: line.code,
      name: line.name,
      routes: line.routes
        .filter((r) => r.isActive && r.geometryStatus !== 'FAILED')
        .map((r) => ({ id: r.id, direction: r.direction })),
    }))
    .filter((line) => line.routes.length > 0);
}

/** Línea y sentido de un recorrido activo con trazado válido. Elegir el sentido emite el id del recorrido. */
export function RoutePicker({
  selected,
  onSelect,
  disabled,
}: {
  selected: number | null;
  onSelect: (routeId: number | null) => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [pickedLineId, setPickedLineId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    loadOfferedLines().then(
      (lines) => active && setLoad({ status: 'ready', lines }),
      () => active && setLoad({ status: 'error' }),
    );
    return () => {
      active = false;
    };
  }, []);

  if (load.status === 'loading') {
    return <Text style={[Type.body, { color: theme.textSecondary }]}>Cargando recorridos…</Text>;
  }
  if (load.status === 'error') {
    return (
      <Banner variant="error" icon={BANNER_ICONS.error} title="No se pudieron cargar los recorridos." />
    );
  }
  if (load.lines.length === 0) {
    return <Text style={[Type.body, { color: theme.textSecondary }]}>No hay recorridos disponibles.</Text>;
  }

  const { lines } = load;
  const lineId = pickedLineId ?? lines.find((l) => l.routes.some((r) => r.id === selected))?.id ?? null;
  const line = lines.find((l) => l.id === lineId);
  const routes = line
    ? DIRECTION_ORDER.flatMap((d) => line.routes.filter((r) => r.direction === d))
    : [];

  return (
    <View style={styles.root}>
      <Text style={[Type.bodyStrong, { color: theme.text }]}>Línea</Text>
      <View role="radiogroup" accessibilityLabel="Línea" style={styles.group}>
        {lines.map((l) => (
          <ChoiceChip
            key={l.id}
            label={`${l.code} · ${l.name}`}
            selected={l.id === lineId}
            onPress={() => {
              if (disabled) return;
              setPickedLineId(l.id);
              // El sentido elegido en otra línea no vale para esta.
              if (!l.routes.some((r) => r.id === selected)) onSelect(null);
            }}
          />
        ))}
      </View>
      {line ? (
        <>
          <Text style={[Type.bodyStrong, { color: theme.text }]}>Sentido</Text>
          <View role="radiogroup" accessibilityLabel="Sentido" style={styles.group}>
            {routes.map((r) => (
              <ChoiceChip
                key={r.id}
                label={DIRECTION_LABEL[r.direction]}
                selected={r.id === selected}
                onPress={() => !disabled && onSelect(r.id)}
              />
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: Spacing.two },
  group: { gap: Spacing.two },
});
