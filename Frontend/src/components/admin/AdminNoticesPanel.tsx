import {
  Bell,
  BusFront,
  CalendarClock,
  MapPinOff,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ChoiceChip } from '@/components/driver/ChoiceChip';
import { adjustUnread, applyUnreadTotal, useUnreadCount } from '@/components/notices';
import { formatRelativeNoticeTime } from '@/components/notices/formatters';
import { Banner, BANNER_ICONS, Button, ConfirmDialog, ListFooter } from '@/components/ui';
import { Border, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type AppNotification,
} from '@/services/notificationsService';
import { onRealtime, onRealtimeReconnect } from '@/services/realtime';

import {
  ADMIN_NOTICE_FILTERS,
  adminNoticeTarget,
  adminNoticeTitle,
  noticeAccessibilityLabel,
  type AdminNoticeFilter,
} from './adminNoticeRules';
import { Empty, PagedFooter } from './async';
import type { SectionBodyProps } from './SectionBodies';
import { usePagedList } from './use-paged-list';
import { usePanelAction } from './use-panel-action';

const PAGE_SIZE = 20;

const fetchFor = (unread?: true) => (page: number) =>
  getNotifications({ page, pageSize: PAGE_SIZE, unread });

// Una función por filtro, fija: usePagedList vuelve a la página 1 cuando cambia la que recibe.
const FETCH: Record<AdminNoticeFilter, ReturnType<typeof fetchFor>> = {
  all: fetchFor(),
  unread: fetchFor(true),
};

const EMPTY: Record<AdminNoticeFilter, string> = {
  all: 'No hay avisos.',
  unread: 'No hay avisos sin leer.',
};

const ICONS: Record<string, LucideIcon> = {
  NEW_INCIDENT: TriangleAlert,
  VEHICLE_OUT_OF_SERVICE: BusFront,
  LOCATION_STALE: MapPinOff,
  SHIFT_NOT_STARTED: CalendarClock,
};

export default function AdminNoticesPanel({ onOpenTarget }: SectionBodyProps) {
  const theme = useTheme();
  const unreadCount = useUnreadCount();
  const [filter, setFilter] = useState<AdminNoticeFilter>('all');
  const { items, total, loading, loadingMore, error, loadMore, reload, retry, replaceItem, hasMore } =
    usePagedList(FETCH[filter], (n) => n.id);
  const { notice, setNotice, busy, confirm, askConfirm, run } = usePanelAction();
  // Un doble toque antes de la respuesta descontaría dos veces el mismo aviso.
  const marking = useRef(new Set<number>());

  useEffect(() => {
    const offNew = onRealtime('notification:new', () => void reload());
    const offReconnect = onRealtimeReconnect(() => void reload());
    return () => {
      offNew();
      offReconnect();
    };
  }, [reload]);

  const changeFilter = (next: AdminNoticeFilter) => {
    setFilter(next);
    setNotice(null);
  };

  const openNotice = async (n: AppNotification) => {
    if (n.readAt === null && !marking.current.has(n.id)) {
      marking.current.add(n.id);
      try {
        const updated = await markNotificationRead(n.id);
        replaceItem((item) => item.id === n.id, updated, { moved: filter === 'unread' });
        adjustUnread(-1);
      } catch {
        setNotice({ kind: 'error', text: 'No se pudo marcar el aviso como leído.' });
      } finally {
        marking.current.delete(n.id);
      }
    }
    onOpenTarget?.(adminNoticeTarget(n));
  };

  const askMarkAll = () =>
    askConfirm({
      title: 'Marcar todos los avisos como leídos',
      message: 'Los avisos siguen en la lista, sin la marca de no leído.',
      confirmLabel: 'Marcar todos como leídos',
      onConfirm: () =>
        void run(
          () => markAllNotificationsRead(),
          'Avisos marcados como leídos.',
          () => {
            applyUnreadTotal(0);
            void reload();
          },
        ),
    });

  const body = () => {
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
      return <Empty text={EMPTY[filter]} />;
    }
    return (
      <>
        {items.map((n) => (
          <NoticeItem key={n.id} notice={n} onOpen={() => void openNotice(n)} />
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
  };

  return (
    <View style={styles.wrapper}>
      <View role="radiogroup" accessibilityLabel="Mostrar" style={styles.chips}>
        {ADMIN_NOTICE_FILTERS.map((f) => (
          <ChoiceChip
            key={f.key}
            label={f.label}
            selected={filter === f.key}
            onPress={() => changeFilter(f.key)}
          />
        ))}
      </View>
      {unreadCount > 0 && (
        <Button
          label="Marcar todos como leídos"
          variant="secondary"
          fullWidth={false}
          disabled={busy}
          onPress={askMarkAll}
        />
      )}
      {notice && (
        <Banner
          variant={notice.kind}
          icon={notice.kind === 'error' ? BANNER_ICONS.error : BANNER_ICONS.success}
          title={notice.text}
        />
      )}
      {body()}
      <ConfirmDialog
        visible={confirm?.open ?? false}
        title={confirm?.title ?? ''}
        message={confirm?.message}
        confirmLabel={confirm?.confirmLabel ?? 'Confirmar'}
        cancelLabel="Volver"
        loading={busy}
        onConfirm={() => confirm?.onConfirm()}
        onCancel={() => askConfirm(null)}
      />
    </View>
  );
}

function NoticeItem({ notice: n, onOpen }: { notice: AppNotification; onOpen: () => void }) {
  const theme = useTheme();
  const focus = useKeyboardFocusRing();
  const unread = n.readAt === null;
  const time = formatRelativeNoticeTime(n.createdAt);
  const Icon = ICONS[n.type] ?? Bell;

  return (
    <View style={[styles.row, { borderTopColor: theme.border }]}>
      <Pressable
        role="button"
        accessibilityLabel={noticeAccessibilityLabel(n, time)}
        onPress={onOpen}
        {...focus.handlers}
        style={[styles.rowPress, focus.ringStyle]}
      >
        <Icon size={22} color={theme.text} strokeWidth={2} aria-hidden />
        <View style={styles.texts}>
          <View style={styles.titleRow}>
            <Text
              style={[unread ? Type.bodyStrong : Type.body, styles.title, { color: theme.text }]}
            >
              {adminNoticeTitle(n.type)}
            </Text>
            {unread ? (
              <View aria-hidden style={[styles.unreadDot, { backgroundColor: theme.primary }]} />
            ) : null}
          </View>
          <Text style={[Type.body, { color: theme.text }]}>{n.message}</Text>
          {time ? <Text style={[Type.caption, { color: theme.textSecondary }]}>{time}</Text> : null}
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: Spacing.three },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  row: { borderTopWidth: Border.thin, paddingTop: Spacing.two },
  rowPress: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.three,
    minHeight: Touch.min,
    borderRadius: Radius.sm,
  },
  texts: { flex: 1, gap: Spacing.one },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  title: { flex: 1, minWidth: 0 },
  unreadDot: { width: 10, height: 10, borderRadius: Radius.pill },
  more: { marginTop: Spacing.three },
});
