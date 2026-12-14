import { useRouter, type Href } from 'expo-router';
import { Bell, CircleAlert, CircleCheck } from 'lucide-react-native';
import { useCallback, useRef, type ComponentRef } from 'react';
import { FlatList, Platform, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/account';
import {
  LiveRegion,
  NoticeRow,
  resolveNoticeRoute,
  UndoBar,
  useNoticesFeed,
  useUnreadCount,
} from '@/components/notices';
import {
  Banner,
  Button,
  EmptyState,
  ListFooter,
  ScreenHeader,
  ScreenState,
  TabButton,
} from '@/components/ui';
import { Border, MaxContentWidth, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';
import { focusNode } from '@/lib/a11y';
import type { AppNotification } from '@/services/notificationsService';
import { useSession } from '@/services/session';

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

  return (
    <TabButton
      label={label}
      selected={selected}
      onPress={onPress}
      color={theme.text}
      iconSize={18}
      numberOfLines={1}
      labelStyle={[Type.label, { fontWeight: selected ? '700' : '400' }]}
      style={({ pressed }) => [
        styles.filterTab,
        {
          backgroundColor: selected ? theme.surface : theme.background,
          borderColor: selected ? theme.border : 'transparent',
        },
        pressed && styles.pressed,
      ]}
    />
  );
}

export default function AvisosScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { status, user } = useSession();
  const unreadCount = useUnreadCount();
  const avatarFocus = useKeyboardFocusRing();
  const {
    filter,
    items,
    loading,
    refreshing,
    loadingMore,
    loadError,
    moreError,
    actionError,
    hasPendingDelete,
    announcement,
    changeFilter,
    retry,
    refresh,
    loadNextPage,
    retryNextPage,
    openNotice,
    deleteNotice,
    undoDelete,
    commitPendingDelete,
  } = useNoticesFeed();

  const isGuest = status === 'guest';

  const rowRefs = useRef(new Map<number, ComponentRef<typeof Pressable>>());
  const listHeadingRef = useRef<ComponentRef<typeof View>>(null);

  const goTo = useCallback(
    (href: Href) => {
      void commitPendingDelete();
      router.push(href);
    },
    [commitPendingDelete, router],
  );

  const handleOpenNotice = useCallback(
    (notice: AppNotification) => {
      openNotice(notice);
      const route = resolveNoticeRoute(notice);
      if (route) goTo(route);
    },
    [goTo, openNotice],
  );

  const handleDeleteNotice = useCallback(
    (notice: AppNotification) => {
      const index = items.findIndex((item) => item.id === notice.id);
      const neighbor = items[index + 1] ?? items[index - 1] ?? null;
      const focusTarget = neighbor ? rowRefs.current.get(neighbor.id) ?? null : null;
      focusNode(focusTarget ?? listHeadingRef.current);
      deleteNotice(notice);
    },
    [deleteNotice, items],
  );

  const handleUndoDelete = useCallback(() => {
    const restored = undoDelete();
    if (!restored) return;
    setTimeout(() => {
      focusNode(rowRefs.current.get(restored.id) ?? null);
    }, 50);
  }, [undoDelete]);

  const unreadTabLabel = unreadCount > 0 ? `No leídos (${unreadCount})` : 'No leídos';

  const avatarButton = (
    <Pressable
      role="button"
      accessibilityLabel="Abrir tu cuenta"
      onPress={() => goTo('/profile')}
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
      <EmptyState
        icon={CircleCheck}
        title="Estás al día"
        message="No tienes avisos sin leer."
        action={{
          label: 'Ver todos los avisos',
          variant: 'secondary',
          onPress: () => changeFilter('all'),
        }}
      />
    ) : (
      <EmptyState
        icon={Bell}
        title="Aún no tienes avisos"
        message={
          isGuest
            ? 'Sube a un bus para recibir avisos durante tu viaje.'
            : 'Sube a un bus o guarda tus líneas favoritas para recibir avisos aquí.'
        }
        action={{
          label: 'Subir al bus',
          onPress: () => goTo('/viaje'),
        }}
      />
    );

  const listFooter = (
    <ListFooter
      loading={loadingMore}
      loadingLabel="Cargando más avisos"
      error={moreError}
      onRetry={retryNextPage}
    />
  );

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
              onPress={() => changeFilter('all')}
            />
            <FilterTab
              label={unreadTabLabel}
              selected={filter === 'unread'}
              onPress={() => changeFilter('unread')}
            />
          </View>
        </View>

        <LiveRegion message={announcement} />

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

        <UndoBar
          visible={hasPendingDelete}
          onUndo={handleUndoDelete}
          onClose={() => void commitPendingDelete()}
        />

        {loading ? (
          <ScreenState
            status="loading"
            label="Cargando avisos…"
            accessibilityLabel="Cargando avisos"
          />
        ) : loadError ? (
          <ScreenState status="error" title={loadError.title} message={loadError.message}>
            <Button label="Reintentar" onPress={retry} />
          </ScreenState>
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
                onRefresh={refresh}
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
  pressed: {
    transform: [{ scale: 0.98 }],
  },
});
