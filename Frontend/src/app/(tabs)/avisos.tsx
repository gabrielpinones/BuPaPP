import { useFocusEffect, useRouter } from 'expo-router';
import { Bell, Check, CircleAlert, CircleCheck, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  findNodeHandle,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/account';
import { keyActivation } from '@/components/account/useKeyActivation';
import {
  adjustUnread,
  applyUnreadTotal,
  describeDeleteNoticeError,
  describeMarkReadError,
  describeNoticesLoadError,
  getNoticeMeta,
  NoticeRow,
  refreshUnreadCount,
  resolveNoticeRoute,
  useKeyboardFocusRing,
  useUnreadCount,
  type ScreenErrorCopy,
} from '@/components/notices';
import { Banner, Button, ScreenHeader } from '@/components/ui';
import { Border, MaxContentWidth, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/services/api';
import {
  deleteNotification,
  getNotifications,
  markNotificationRead,
  type AppNotification,
} from '@/services/notificationsService';
import { onRealtime } from '@/services/realtime';
import { useSession } from '@/services/session';

type NoticeFilter = 'all' | 'unread';

interface PendingDelete {
  notice: AppNotification;
  index: number;
}

const PAGE_SIZE = 20;

function focusNode(node: ComponentRef<typeof Pressable> | ComponentRef<typeof View> | null) {
  if (!node) return;
  if (Platform.OS === 'web') {
    (node as unknown as { focus?: () => void }).focus?.();
  } else {
    const handle = findNodeHandle(node);
    if (handle) AccessibilityInfo.setAccessibilityFocus(handle);
  }
}

function FilterTab({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { handlers, ringStyle } = useKeyboardFocusRing();

  return (
    <Pressable
      role="tab"
      aria-selected={selected}
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      {...keyActivation(onPress)}
      {...handlers}
      style={({ pressed }) => [
        styles.filterTab,
        {
          backgroundColor: selected ? theme.surface : theme.background,
          borderColor: selected ? theme.border : 'transparent',
        },
        pressed && styles.pressed,
        ringStyle,
      ]}
    >
      {selected ? <Check size={18} color={theme.text} strokeWidth={2.5} aria-hidden /> : null}
      <Text
        numberOfLines={1}
        style={[
          Type.label,
          { color: theme.text, fontWeight: selected ? '700' : '400' },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export default function AvisosScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { status, user } = useSession();
  const unreadCount = useUnreadCount();
  const avatarFocus = useKeyboardFocusRing();
  const undoFocus = useKeyboardFocusRing();
  const closeUndoFocus = useKeyboardFocusRing();

  const isGuest = status === 'guest';
  const sessionActive = status === 'user' || status === 'guest';

  const [filter, setFilter] = useState<NoticeFilter>('all');
  const [items, setItems] = useState<AppNotification[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<ScreenErrorCopy | null>(null);
  const [moreError, setMoreError] = useState<ScreenErrorCopy | null>(null);
  const [actionError, setActionError] = useState<ScreenErrorCopy | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const pendingDeleteRef = useRef<PendingDelete | null>(null);
  const sessionActiveRef = useRef(sessionActive);
  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const loadedFilterRef = useRef<NoticeFilter | null>(null);
  const rowRefs = useRef(new Map<number, ComponentRef<typeof Pressable>>());
  const listHeadingRef = useRef<ComponentRef<typeof View>>(null);

  useEffect(() => {
    sessionActiveRef.current = sessionActive;
  }, [sessionActive]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const announce = useCallback((message: string) => {
    setAnnouncement('');
    setTimeout(() => {
      if (mountedRef.current) setAnnouncement(message);
    }, 30);
  }, []);

  const commitPendingDelete = useCallback(async () => {
    const pending = pendingDeleteRef.current;
    if (!pending) return;
    pendingDeleteRef.current = null;
    if (mountedRef.current) setPendingDelete(null);
    if (!sessionActiveRef.current) return;

    try {
      await deleteNotification(pending.notice.id);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return;
      if (!mountedRef.current || !sessionActiveRef.current) return;
      setItems((prev) => {
        if (prev.some((item) => item.id === pending.notice.id)) return prev;
        const next = [...prev];
        const insertAt = Math.min(Math.max(0, pending.index), next.length);
        next.splice(insertAt, 0, pending.notice);
        return next;
      });
      setTotal((prev) => prev + 1);
      if (pending.notice.readAt === null) {
        adjustUnread(1);
      }
      setActionError(describeDeleteNoticeError());
    }
  }, []);

  const loadFirstPage = useCallback(
    async (targetFilter: NoticeFilter, mode: 'initial' | 'refresh' | 'focus') => {
      const seq = ++requestSeqRef.current;
      const filterChanged = loadedFilterRef.current !== targetFilter;

      if (mode === 'initial' || filterChanged) {
        setLoading(true);
        setLoadError(null);
        setMoreError(null);
      } else if (mode === 'refresh') {
        setRefreshing(true);
        setActionError(null);
      }

      try {
        const res = await getNotifications({
          page: 1,
          pageSize: PAGE_SIZE,
          unread: targetFilter === 'unread' ? true : undefined,
        });
        if (!mountedRef.current || requestSeqRef.current !== seq) return;

        loadedFilterRef.current = targetFilter;
        const hiddenId = pendingDeleteRef.current?.notice.id ?? null;
        const filteredItems =
          hiddenId === null ? res.items : res.items.filter((item) => item.id !== hiddenId);

        setItems(filteredItems);
        setPage(res.page);
        setTotal(hiddenId !== null && filteredItems.length < res.items.length ? Math.max(0, res.total - 1) : res.total);
        setLoadError(null);
        setMoreError(null);

        if (targetFilter === 'unread') {
          const adjustedTotal =
            hiddenId !== null && pendingDeleteRef.current?.notice.readAt === null
              ? Math.max(0, res.total - 1)
              : res.total;
          applyUnreadTotal(adjustedTotal);
        } else {
          void refreshUnreadCount();
        }
      } catch (error) {
        if (!mountedRef.current || requestSeqRef.current !== seq) return;
        const copy = describeNoticesLoadError(error);
        if (mode === 'initial' || filterChanged) {
          setItems([]);
          setLoadError(copy);
        } else {
          setActionError(copy);
        }
      } finally {
        if (mountedRef.current && requestSeqRef.current === seq) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [],
  );

  useFocusEffect(
    useCallback(() => {
      const mode = loadedFilterRef.current === filter ? 'focus' : 'initial';
      void loadFirstPage(filter, mode);
      return () => {
        void commitPendingDelete();
      };
    }, [filter, loadFirstPage, commitPendingDelete]),
  );

  // Avisos nuevos por socket: se agregan arriba en la bandeja activa.
  useEffect(() => {
    return onRealtime('notification:new', (event) => {
      if (!mountedRef.current) return;
      if (pendingDeleteRef.current?.notice.id === event.id) return;
      if (filter === 'unread' && event.readAt !== null) return;

      const incoming: AppNotification = {
        id: event.id,
        type: event.type,
        message: event.message,
        payload: event.payload,
        relatedType: event.relatedType,
        relatedId: event.relatedId,
        createdAt: event.createdAt,
        readAt: event.readAt,
      };

      setItems((prev) => {
        if (prev.some((item) => item.id === incoming.id)) return prev;
        return [incoming, ...prev];
      });
      setTotal((prev) => prev + 1);
      setLoadError(null);
      announce(`Nuevo aviso: ${getNoticeMeta(incoming.type).title}.`);
    });
  }, [filter, announce]);

  const handleFilterChange = useCallback(
    (next: NoticeFilter) => {
      if (next === filter) return;
      void commitPendingDelete();
      setActionError(null);
      setFilter(next);
    },
    [filter, commitPendingDelete],
  );

  const loadNextPage = useCallback(async () => {
    if (loading || loadingMoreRef.current || moreError) return;
    if (items.length >= total) return;

    loadingMoreRef.current = true;
    setLoadingMore(true);
    setMoreError(null);
    const seq = requestSeqRef.current;
    const nextPage = page + 1;

    try {
      const res = await getNotifications({
        page: nextPage,
        pageSize: PAGE_SIZE,
        unread: filter === 'unread' ? true : undefined,
      });
      if (!mountedRef.current || requestSeqRef.current !== seq) return;
      const hiddenId = pendingDeleteRef.current?.notice.id ?? null;
      setItems((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        const additions = res.items.filter(
          (item) => item.id !== hiddenId && !seen.has(item.id),
        );
        return additions.length > 0 ? [...prev, ...additions] : prev;
      });
      setPage(res.page);
      setTotal(res.total);
    } catch (error) {
      if (!mountedRef.current || requestSeqRef.current !== seq) return;
      setMoreError(describeNoticesLoadError(error));
    } finally {
      loadingMoreRef.current = false;
      if (mountedRef.current) setLoadingMore(false);
    }
  }, [filter, items.length, loading, moreError, page, total]);

  const handleOpenNotice = useCallback(
    (notice: AppNotification) => {
      setActionError(null);
      const route = resolveNoticeRoute(notice);

      if (notice.readAt === null) {
        const optimisticReadAt = new Date().toISOString();
        const originalIndex = items.findIndex((item) => item.id === notice.id);

        if (filter === 'unread') {
          setItems((prev) => prev.filter((item) => item.id !== notice.id));
          setTotal((prev) => Math.max(0, prev - 1));
        } else {
          setItems((prev) =>
            prev.map((item) =>
              item.id === notice.id ? { ...item, readAt: optimisticReadAt } : item,
            ),
          );
        }
        adjustUnread(-1);

        void markNotificationRead(notice.id)
          .then((updated) => {
            if (!mountedRef.current) return;
            setItems((prev) =>
              prev.map((item) =>
                item.id === notice.id ? { ...item, readAt: updated.readAt } : item,
              ),
            );
          })
          .catch((error) => {
            if (error instanceof ApiError && error.status === 404) {
              if (!mountedRef.current) return;
              setItems((prev) => prev.filter((item) => item.id !== notice.id));
              return;
            }
            if (!mountedRef.current) return;
            adjustUnread(1);
            if (filter === 'unread') {
              setItems((prev) => {
                if (prev.some((item) => item.id === notice.id)) return prev;
                const next = [...prev];
                const at = Math.min(Math.max(0, originalIndex), next.length);
                next.splice(at, 0, notice);
                return next;
              });
              setTotal((prev) => prev + 1);
            } else {
              setItems((prev) =>
                prev.map((item) =>
                  item.id === notice.id ? { ...item, readAt: null } : item,
                ),
              );
            }
            setActionError(describeMarkReadError());
          });
      }

      if (route) {
        void commitPendingDelete();
        router.push(route);
      }
    },
    [commitPendingDelete, filter, items, router],
  );

  const handleDeleteNotice = useCallback(
    (notice: AppNotification) => {
      void commitPendingDelete();
      setActionError(null);

      const index = items.findIndex((item) => item.id === notice.id);
      const neighbor = items[index + 1] ?? items[index - 1] ?? null;
      const focusTarget = neighbor ? rowRefs.current.get(neighbor.id) ?? null : null;
      focusNode(focusTarget ?? listHeadingRef.current);

      setItems((prev) => prev.filter((item) => item.id !== notice.id));
      setTotal((prev) => Math.max(0, prev - 1));
      if (notice.readAt === null) {
        adjustUnread(-1);
      }

      const nextPending: PendingDelete = { notice, index: Math.max(0, index) };
      pendingDeleteRef.current = nextPending;
      setPendingDelete(nextPending);

      const { title } = getNoticeMeta(notice.type);
      announce(`Aviso borrado: ${title}. Puedes deshacer esta acción.`);
    },
    [announce, commitPendingDelete, items],
  );

  const handleUndoDelete = useCallback(() => {
    const pending = pendingDeleteRef.current;
    if (!pending) return;
    pendingDeleteRef.current = null;
    setPendingDelete(null);
    setActionError(null);

    const canShowInFilter = filter === 'all' || pending.notice.readAt === null;
    if (canShowInFilter) {
      setItems((prev) => {
        if (prev.some((item) => item.id === pending.notice.id)) return prev;
        const next = [...prev];
        const insertAt = Math.min(Math.max(0, pending.index), next.length);
        next.splice(insertAt, 0, pending.notice);
        return next;
      });
      setTotal((prev) => prev + 1);
    }

    if (pending.notice.readAt === null) {
      adjustUnread(1);
    }

    const { title } = getNoticeMeta(pending.notice.type);
    announce(`Se restauró el aviso: ${title}.`);

    setTimeout(() => {
      focusNode(rowRefs.current.get(pending.notice.id) ?? null);
    }, 50);
  }, [announce, filter]);

  const unreadTabLabel = unreadCount > 0 ? `No leídos (${unreadCount})` : 'No leídos';

  const avatarButton = (
    <Pressable
      role="button"
      accessibilityLabel="Abrir tu cuenta"
      onPress={() => {
        void commitPendingDelete();
        router.push('/profile');
      }}
      {...avatarFocus.handlers}
      style={({ pressed }) => [
        styles.avatarButton,
        pressed && styles.pressed,
        avatarFocus.ringStyle,
      ]}
    >
      <Avatar
        name={isGuest ? null : user?.name}
        photoUrl={user?.photoUrl}
        size={40}
        guest={isGuest}
      />
    </Pressable>
  );

  const emptyBlock =
    filter === 'unread' ? (
      <View style={styles.empty}>
        <CircleCheck size={40} color={theme.text} strokeWidth={2} aria-hidden />
        <Text
          role="heading"
          aria-level={2}
          style={[Type.title, styles.centerText, { color: theme.text }]}
        >
          Estás al día
        </Text>
        <Text style={[Type.body, styles.centerText, { color: theme.textSecondary }]}>
          No tienes avisos sin leer.
        </Text>
        <Button
          label="Ver todos los avisos"
          variant="secondary"
          fullWidth={false}
          style={styles.centerButton}
          onPress={() => handleFilterChange('all')}
        />
      </View>
    ) : (
      <View style={styles.empty}>
        <Bell size={40} color={theme.text} strokeWidth={2} aria-hidden />
        <Text
          role="heading"
          aria-level={2}
          style={[Type.title, styles.centerText, { color: theme.text }]}
        >
          Aún no tienes avisos
        </Text>
        <Text style={[Type.body, styles.centerText, { color: theme.textSecondary }]}>
          {isGuest
            ? 'Sube a un bus para recibir avisos durante tu viaje.'
            : 'Sube a un bus o guarda tus líneas favoritas para recibir avisos aquí.'}
        </Text>
        <Button
          label="Subir al bus"
          fullWidth={false}
          style={styles.centerButton}
          onPress={() => {
            void commitPendingDelete();
            router.push('/viaje');
          }}
        />
      </View>
    );

  const listFooter = loadingMore ? (
    <View style={styles.footer}>
      <ActivityIndicator
        size="small"
        color={theme.primary}
        accessibilityLabel="Cargando más avisos"
      />
      <Text style={[Type.caption, { color: theme.textSecondary }]}>Cargando más avisos…</Text>
    </View>
  ) : moreError ? (
    <View style={styles.footerError}>
      <Banner
        variant="error"
        icon={CircleAlert}
        title={moreError.title}
        message={moreError.message}
      />
      <Button
        label="Reintentar"
        variant="secondary"
        fullWidth={false}
        style={styles.centerButton}
        onPress={() => {
          setMoreError(null);
          void loadNextPage();
        }}
      />
    </View>
  ) : undefined;

  return (
    <GestureHandlerRootView style={[styles.screen, { backgroundColor: theme.background }]}>
      <SafeAreaView
        style={[styles.screen, { backgroundColor: theme.background }]}
        edges={['top', 'left', 'right']}
      >
        <View
          ref={listHeadingRef}
          tabIndex={Platform.OS === 'web' ? -1 : undefined}
          style={styles.columnHeader}
        >
          <ScreenHeader title="Avisos" safeTop={false} right={avatarButton} />

          <View
            role="tablist"
            accessibilityLabel="Filtrar avisos"
            style={styles.filterRow}
          >
            <FilterTab
              label="Todos"
              selected={filter === 'all'}
              onPress={() => handleFilterChange('all')}
            />
            <FilterTab
              label={unreadTabLabel}
              selected={filter === 'unread'}
              onPress={() => handleFilterChange('unread')}
            />
          </View>
        </View>

        <View
          role="status"
          accessibilityLiveRegion="polite"
          style={styles.srOnly}
        >
          <Text>{announcement}</Text>
        </View>

        {actionError ? (
          <View style={styles.bannerWrap}>
            <Banner
              variant="error"
              icon={CircleAlert}
              title={actionError.title}
              message={actionError.message}
            />
          </View>
        ) : null}

        <View role="region" accessibilityLabel="Acciones recientes" style={styles.undoRegion}>
          {pendingDelete ? (
            <View
              style={[
                styles.undoBar,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Text style={[Type.bodyStrong, styles.undoText, { color: theme.text }]}>
                Aviso borrado.
              </Text>
              <Pressable
                role="button"
                accessibilityLabel="Deshacer"
                onPress={handleUndoDelete}
                {...undoFocus.handlers}
                style={({ pressed }) => [
                  styles.undoAction,
                  { backgroundColor: theme.primary },
                  pressed && styles.pressed,
                  undoFocus.ringStyle,
                ]}
              >
                <Text style={[Type.label, { color: theme.onPrimary }]}>Deshacer</Text>
              </Pressable>
              <Pressable
                role="button"
                accessibilityLabel="Cerrar aviso de borrado"
                onPress={() => void commitPendingDelete()}
                {...closeUndoFocus.handlers}
                style={({ pressed }) => [
                  styles.undoClose,
                  pressed && styles.pressed,
                  closeUndoFocus.ringStyle,
                ]}
              >
                <X size={20} color={theme.text} strokeWidth={2} aria-hidden />
              </Pressable>
            </View>
          ) : null}
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator
              size="large"
              color={theme.primary}
              accessibilityLabel="Cargando avisos"
            />
            <Text style={[Type.body, { color: theme.text }]}>Cargando avisos…</Text>
          </View>
        ) : loadError ? (
          <View style={styles.errorState}>
            <Banner
              variant="error"
              icon={CircleAlert}
              title={loadError.title}
              message={loadError.message}
            />
            <Button
              label="Reintentar"
              onPress={() => void loadFirstPage(filter, 'initial')}
            />
          </View>
        ) : (
          <FlatList
            data={items}
            keyExtractor={(item) => String(item.id)}
            renderItem={({ item }) => (
              <NoticeRow
                notice={item}
                onOpen={handleOpenNotice}
                onDelete={handleDeleteNotice}
                rowRef={(node) => {
                  if (node) rowRefs.current.set(item.id, node);
                  else rowRefs.current.delete(item.id);
                }}
              />
            )}
            contentContainerStyle={[
              styles.listContent,
              items.length === 0 && styles.listEmptyContent,
            ]}
            ListEmptyComponent={emptyBlock}
            ListFooterComponent={listFooter}
            onEndReached={() => void loadNextPage()}
            onEndReachedThreshold={0.4}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  void commitPendingDelete();
                  void loadFirstPage(filter, 'refresh');
                }}
                tintColor={theme.primary}
              />
            }
          />
        )}
      </SafeAreaView>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  columnHeader: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  avatarButton: {
    minWidth: Touch.min,
    minHeight: Touch.min,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.pill,
  },
  filterRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two + Spacing.one,
  },
  filterTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one + Spacing.half,
    minHeight: Touch.min,
    paddingHorizontal: Spacing.three,
    borderWidth: Border.thin,
    borderRadius: Radius.pill,
  },
  bannerWrap: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two,
  },
  undoRegion: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.three,
  },
  undoBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingLeft: Spacing.three,
    paddingRight: Spacing.one,
    paddingVertical: Spacing.one,
    marginBottom: Spacing.two,
    borderWidth: Border.thin,
    borderRadius: Radius.md,
  },
  undoText: {
    flex: 1,
  },
  undoAction: {
    minHeight: Touch.min,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  undoClose: {
    minWidth: Touch.min,
    minHeight: Touch.min,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingBottom: Spacing.five,
  },
  listEmptyContent: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
  },
  errorState: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
  },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.five,
  },
  centerText: {
    textAlign: 'center',
  },
  centerButton: {
    alignSelf: 'center',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.four,
  },
  footerError: {
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.three,
  },
  pressed: {
    transform: [{ scale: 0.98 }],
  },
  srOnly: {
    position: 'absolute',
    width: 1,
    height: 1,
    overflow: 'hidden',
    opacity: 0,
  },
});
