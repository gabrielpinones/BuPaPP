import { useCallback } from 'react';
import { StyleSheet, Text } from 'react-native';

import { ListFooter } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { listStatusChanges, type StatusChange } from '@/services/admin/vehicles';

import { Empty, PagedFooter, Row } from './async';
import { VEHICLE_STATUS } from './labels';
import { usePagedList } from './use-paged-list';

const ROLE_LABEL: Record<string, string> = { DRIVER: 'conductor', ADMIN: 'admin' };

const dateFormat = new Intl.DateTimeFormat('es-CL', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

const statusLabel = (status: string) => VEHICLE_STATUS[status] ?? status;

function describe(change: StatusChange) {
  const role = ROLE_LABEL[change.changedBy.role] ?? change.changedBy.role.toLowerCase();
  const when = dateFormat.format(new Date(change.changedAt)).replace(',', '');
  const lines = [`${when} · ${change.changedBy.name} (${role})`];
  if (change.reason) lines.push(`Motivo: ${change.reason}`);
  return lines;
}

export function VehicleStatusHistory({ vehicleId }: { vehicleId: number }) {
  const theme = useTheme();
  const fetchPage = useCallback((page: number) => listStatusChanges(vehicleId, page), [vehicleId]);
  const { items, total, loading, loadingMore, error, loadMore, reload, retry, hasMore } =
    usePagedList(fetchPage);

  if (loading) {
    return <Text style={[Type.body, { color: theme.text }]}>Cargando historial…</Text>;
  }
  if (items.length === 0 && error) {
    return (
      <ListFooter
        loading={false}
        loadingLabel="Cargando más"
        error={{ title: 'No se pudo cargar', message: error }}
        onRetry={() => void reload()}
      />
    );
  }
  if (items.length === 0) {
    return <Empty text="Sin cambios de estado registrados." />;
  }

  return (
    <>
      {items.map((c) => (
        <Row
          key={c.id}
          title={`${statusLabel(c.fromStatus)} → ${statusLabel(c.toStatus)}`}
          lines={describe(c)}
        />
      ))}
      <PagedFooter
        count={items.length}
        total={total}
        hasMore={hasMore}
        loadingMore={loadingMore}
        error={error}
        onLoadMore={() => void loadMore()}
        onRetry={() => void retry()}
        style={styles.more}
      />
    </>
  );
}

const styles = StyleSheet.create({
  more: { marginTop: Spacing.three },
});
