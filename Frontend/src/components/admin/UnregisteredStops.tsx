import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Banner, BANNER_ICONS, Button, ListFooter } from '@/components/ui';
import { Border, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  listUnregisteredStops,
  reviewUnregisteredStop,
  type UnregisteredStop,
} from '@/services/admin/incidents';
import { ApiError } from '@/services/api';

import { Empty, PagedFooter } from './async';
import { incidentErrorText, unregisteredDetail, unregisteredLabel } from './incidentRules';
import { dayTime } from './labels';
import { usePagedList } from './use-paged-list';
import { usePanelAction } from './use-panel-action';

const PAGE_SIZE = 20;
const fetchPage = (page: number) => listUnregisteredStops(page, PAGE_SIZE);

export default function UnregisteredStops() {
  const theme = useTheme();
  const { items, total, loading, loadingMore, error, loadMore, reload, retry, replaceItem, hasMore } =
    usePagedList(fetchPage, (s) => s.id);
  const { notice, busy, run, setNotice } = usePanelAction();
  // Fila de la última acción: su aviso se muestra ahí y no arriba.
  const [noticeId, setNoticeId] = useState<number | null>(null);

  const review = (u: UnregisteredStop) => {
    setNoticeId(u.id);
    return run(
      () => reviewUnregisteredStop(u.id),
      'Paradero marcado como revisado.',
      (next) => replaceItem((item) => item.id === next.id, next, { moved: true }),
      (e) => {
        if (!(e instanceof ApiError)) return false;
        setNotice({ kind: 'error', text: incidentErrorText(e.code, e.message) });
        // 409: otro admin ya lo revisó. Se marca aquí para que no se ofrezca de nuevo.
        if (e.status === 409) {
          replaceItem(
            (item) => item.id === u.id,
            { ...u, reviewedAt: new Date().toISOString() },
            { moved: true },
          );
        }
        return true;
      },
    );
  };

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
    return <Empty text="No hay paraderos sin registro." />;
  }

  return (
    <View style={styles.wrapper}>
      <Text style={[Type.body, { color: theme.text }]}>
        Paraderos que el conductor no marcó al pasar. Revisarlos deja constancia; el paso sigue sin
        registro.
      </Text>
      {items.map((u) => (
        <View key={u.id} style={[styles.row, { borderTopColor: theme.border }]}>
          <Text style={[Type.bodyStrong, { color: theme.text }]}>{unregisteredLabel(u)}</Text>
          <Text style={[Type.caption, { color: theme.text }]}>
            {unregisteredDetail(u, dayTime)}
          </Text>
          {notice && noticeId === u.id && (
            <Banner
              variant={notice.kind}
              icon={notice.kind === 'error' ? BANNER_ICONS.error : BANNER_ICONS.success}
              title={notice.text}
            />
          )}
          {u.reviewedAt === null && (
            <Button
              label={u.stop ? `Marcar revisado ${u.stop.code}` : 'Marcar revisado'}
              accessibilityLabel={`${u.stop ? `Marcar revisado ${u.stop.code}` : 'Marcar revisado'}, viaje #${u.tripId}`}
              variant="secondary"
              fullWidth={false}
              disabled={busy}
              onPress={() => void review(u)}
            />
          )}
        </View>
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
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: Spacing.two },
  row: { borderTopWidth: Border.thin, paddingTop: Spacing.two, gap: Spacing.two },
  more: { marginTop: Spacing.three },
});
