import { StyleSheet, Text } from 'react-native';

import { ListFooter } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { VehicleRow } from '@/services/admin';
import { api, qs, type Paged } from '@/services/api';

import { Empty, PagedFooter, Row } from './async';
import { VEHICLE_STATUS } from './labels';
import { usePagedList } from './use-paged-list';

const PAGE_SIZE = 20;
const fetchVehicles = (page: number) =>
  api.get<Paged<VehicleRow>>(`/admin/vehicles${qs({ page, pageSize: PAGE_SIZE })}`);

export default function VehiclesPanel() {
  const theme = useTheme();
  const { items, total, loading, loadingMore, error, loadMore, reload, retry, hasMore } =
    usePagedList(fetchVehicles);

  if (loading) {
    return <Text style={[Type.body, { color: theme.text }]}>Cargando…</Text>;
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
    return <Empty text="No hay vehículos registrados." />;
  }

  return (
    <>
      {items.map((v) => (
        <Row
          key={v.id}
          title={`${v.identifier} · ${v.licensePlate}`}
          lines={[
            `${VEHICLE_STATUS[v.status] ?? v.status} · Capacidad ${v.capacity} pasajeros`,
            `Código de vínculo ${v.linkCode}${v.isEnabled ? '' : ' · Deshabilitado'}`,
          ]}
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
