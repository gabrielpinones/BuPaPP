import { StyleSheet, Text } from 'react-native';

import { ListFooter } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { ShiftRow } from '@/services/admin';
import { api, qs, type Paged } from '@/services/api';

import { Empty, PagedFooter, Row } from './async';
import { dayTime, hhmm, SHIFT_STATUS } from './labels';
import { usePagedList } from './use-paged-list';

const PAGE_SIZE = 20;
const fetchShifts = (page: number) =>
  api.get<Paged<ShiftRow>>(`/admin/shifts${qs({ page, pageSize: PAGE_SIZE })}`);

export default function ShiftsPanel() {
  const theme = useTheme();
  const { items, total, loading, loadingMore, error, loadMore, reload, retry, hasMore } =
    usePagedList(fetchShifts);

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
    return <Empty text="No hay turnos registrados." />;
  }

  return (
    <>
      {items.map((s) => (
        <Row
          key={s.id}
          title={`Turno ${s.id} · ${SHIFT_STATUS[s.status] ?? s.status}`}
          lines={[
            `Vehículo ${s.vehicle?.identifier ?? '—'} · ${dayTime(s.scheduledStart)} a ${hhmm(s.scheduledEnd)}`,
            ...s.trips.map(
              (t) =>
                `Viaje ${t.sequence} · ${hhmm(t.scheduledStart)} · ${SHIFT_STATUS[t.status] ?? t.status}`,
            ),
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
