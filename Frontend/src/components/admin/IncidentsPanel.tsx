import { StyleSheet, Text } from 'react-native';

import { ListFooter } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { IncidentRow } from '@/services/admin';
import { api, qs, type Paged } from '@/services/api';

import { Empty, PagedFooter, Row } from './async';
import { dayTime, INCIDENT_STATUS, INCIDENT_TYPE, SEVERITY } from './labels';
import { usePagedList } from './use-paged-list';

const PAGE_SIZE = 20;
const fetchIncidents = (page: number) =>
  api.get<Paged<IncidentRow>>(`/admin/incidents${qs({ page, pageSize: PAGE_SIZE })}`);

export default function IncidentsPanel() {
  const theme = useTheme();
  const { items, total, loading, loadingMore, error, loadMore, reload, retry, hasMore } =
    usePagedList(fetchIncidents);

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
    return <Empty text="No hay incidencias registradas." />;
  }

  return (
    <>
      {items.map((i) => (
        <Row
          key={i.id}
          title={`${INCIDENT_TYPE[i.type] ?? i.type} · Gravedad ${(SEVERITY[i.severity] ?? i.severity).toLowerCase()}`}
          lines={[
            i.description,
            `${INCIDENT_STATUS[i.status] ?? i.status} · ${dayTime(i.reportedAt)}${i.lineCode ? ` · Línea ${i.lineCode}` : ''}`,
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
