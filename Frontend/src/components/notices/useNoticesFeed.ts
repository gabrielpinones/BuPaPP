import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '@/services/api';
import {
  deleteNotification,
  getNotifications,
  markNotificationRead,
  type AppNotification,
} from '@/services/notificationsService';
import { onRealtime, type NotificationNewEvent } from '@/services/realtime';
import { useSession } from '@/services/session';

import {
  describeDeleteNoticeError,
  describeMarkReadError,
  describeNoticesLoadError,
  getNoticeMeta,
  type ScreenErrorCopy,
} from './noticeMeta';
import { adjustUnread, applyUnreadTotal, refreshUnreadCount } from './unreadStore';

export type NoticeFilter = 'all' | 'unread';

interface PendingDelete {
  notice: AppNotification;
  index: number;
}

interface NoticesPage {
  items: AppNotification[];
  total: number;
}

const PAGE_SIZE = 20;

/** Devuelve el aviso a su posición original, salvo que ya esté en la lista. */
function reinsertNotice(
  items: AppNotification[],
  notice: AppNotification,
  index: number,
): AppNotification[] {
  if (items.some((item) => item.id === notice.id)) return items;
  const next = [...items];
  next.splice(Math.min(Math.max(0, index), next.length), 0, notice);
  return next;
}

function toAppNotification(event: NotificationNewEvent): AppNotification {
  return {
    id: event.id,
    type: event.type,
    message: event.message,
    payload: event.payload,
    relatedType: event.relatedType,
    relatedId: event.relatedId,
    createdAt: event.createdAt,
    readAt: event.readAt,
  };
}

/** Oculta el aviso con borrado pendiente; el total baja solo si venía en la página. */
function withoutNotice(page: NoticesPage, hiddenId: number | null): NoticesPage {
  if (hiddenId === null) return page;
  const items = page.items.filter((item) => item.id !== hiddenId);
  const total = items.length < page.items.length ? Math.max(0, page.total - 1) : page.total;
  return { items, total };
}

export function useNoticesFeed() {
  const { status } = useSession();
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
      setItems((prev) => reinsertNotice(prev, pending.notice, pending.index));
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
        const visible = withoutNotice(res, hiddenId);

        setItems(visible.items);
        setPage(res.page);
        setTotal(visible.total);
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

      const incoming = toAppNotification(event);

      setItems((prev) => {
        if (prev.some((item) => item.id === incoming.id)) return prev;
        return [incoming, ...prev];
      });
      setTotal((prev) => prev + 1);
      setLoadError(null);
      announce(`Nuevo aviso: ${getNoticeMeta(incoming.type).title}.`);
    });
  }, [filter, announce]);

  const changeFilter = useCallback(
    (next: NoticeFilter) => {
      if (next === filter) return;
      void commitPendingDelete();
      setActionError(null);
      setFilter(next);
    },
    [filter, commitPendingDelete],
  );

  const retry = useCallback(() => {
    void loadFirstPage(filter, 'initial');
  }, [filter, loadFirstPage]);

  const refresh = useCallback(() => {
    void commitPendingDelete();
    void loadFirstPage(filter, 'refresh');
  }, [filter, commitPendingDelete, loadFirstPage]);

  const loadNextPage = useCallback(async (force = false) => {
    if (loading || loadingMoreRef.current || (moreError && !force)) return;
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

  const retryNextPage = useCallback(() => {
    void loadNextPage(true);
  }, [loadNextPage]);

  /** Marca leído de forma optimista; si el servidor falla, revierte. */
  const openNotice = useCallback(
    (notice: AppNotification) => {
      setActionError(null);
      if (notice.readAt !== null) return;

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
            setItems((prev) => reinsertNotice(prev, notice, originalIndex));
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
    },
    [filter, items],
  );

  const deleteNotice = useCallback(
    (notice: AppNotification) => {
      void commitPendingDelete();
      setActionError(null);

      const index = items.findIndex((item) => item.id === notice.id);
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

  /** Devuelve el aviso restaurado para que la pantalla le mueva el foco. */
  const undoDelete = useCallback((): AppNotification | null => {
    const pending = pendingDeleteRef.current;
    if (!pending) return null;
    pendingDeleteRef.current = null;
    setPendingDelete(null);
    setActionError(null);

    const canShowInFilter = filter === 'all' || pending.notice.readAt === null;
    if (canShowInFilter) {
      setItems((prev) => reinsertNotice(prev, pending.notice, pending.index));
      setTotal((prev) => prev + 1);
    }

    if (pending.notice.readAt === null) {
      adjustUnread(1);
    }

    const { title } = getNoticeMeta(pending.notice.type);
    announce(`Se restauró el aviso: ${title}.`);
    return pending.notice;
  }, [announce, filter]);

  return {
    filter,
    items,
    loading,
    refreshing,
    loadingMore,
    loadError,
    moreError,
    actionError,
    hasPendingDelete: pendingDelete !== null,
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
  };
}
