import { useCallback, useEffect, useRef, useState } from 'react';

import { getHistory, type HistoryItem } from '@/services/meService';
import { getLines, type LineSummary } from '@/services/networkService';

import { computeHistoryDateRange, type DateRangePreset } from './formatters';
import {
  describeHistoryLoadError,
  describeLinesFilterError,
  type HistoryErrorCopy,
  type ScreenErrorCopy,
} from './noticeMeta';

const PAGE_SIZE = 20;

function fetchHistoryPage(datePreset: DateRangePreset, lineId: number | null, page: number) {
  const range = computeHistoryDateRange(datePreset);
  return getHistory({
    page,
    pageSize: PAGE_SIZE,
    from: range.from,
    to: range.to,
    lineId: lineId ?? undefined,
  });
}

/** Líneas para el filtro y viajes paginados del historial según los filtros activos. */
export function useHistoryFeed(datePreset: DateRangePreset, selectedLineId: number | null) {
  const [lines, setLines] = useState<LineSummary[]>([]);
  const [linesError, setLinesError] = useState<ScreenErrorCopy | null>(null);
  const [linesAttempt, setLinesAttempt] = useState(0);

  const [items, setItems] = useState<HistoryItem[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<HistoryErrorCopy | null>(null);
  const [moreError, setMoreError] = useState<HistoryErrorCopy | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<number>>(() => new Set());
  const [attempt, setAttempt] = useState(0);

  const queryKey = `${datePreset}|${selectedLineId ?? 'all'}|${attempt}`;
  const loading = loadedKey !== queryKey;

  // Descartan respuestas que llegan tras desmontar o después de cambiar los filtros.
  const queryKeyRef = useRef(queryKey);
  const loadingMoreRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    queryKeyRef.current = queryKey;
  }, [queryKey]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    getLines()
      .then((data) => {
        if (!active) return;
        setLines(data);
        setLinesError(null);
      })
      .catch(() => {
        if (!active) return;
        setLinesError(describeLinesFilterError());
      });
    return () => {
      active = false;
    };
  }, [linesAttempt]);

  useEffect(() => {
    let active = true;
    fetchHistoryPage(datePreset, selectedLineId, 1)
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setPage(res.page);
        setTotal(res.total);
        setExpandedIds(new Set());
        setLoadError(null);
        setMoreError(null);
        setLoadedKey(queryKey);
      })
      .catch((error) => {
        if (!active) return;
        setItems([]);
        setLoadError(describeHistoryLoadError(error));
        setMoreError(null);
        setLoadedKey(queryKey);
      });
    return () => {
      active = false;
    };
  }, [queryKey, datePreset, selectedLineId]);

  const refresh = useCallback(async () => {
    const expectedKey = queryKey;
    setRefreshing(true);
    setMoreError(null);
    try {
      const res = await fetchHistoryPage(datePreset, selectedLineId, 1);
      if (!mountedRef.current || queryKeyRef.current !== expectedKey) return;
      setItems(res.items);
      setPage(res.page);
      setTotal(res.total);
      setExpandedIds(new Set());
      setLoadError(null);
      setLoadedKey(expectedKey);
    } catch (error) {
      if (!mountedRef.current || queryKeyRef.current !== expectedKey) return;
      setLoadError(describeHistoryLoadError(error));
    } finally {
      if (mountedRef.current && queryKeyRef.current === expectedKey) {
        setRefreshing(false);
      }
    }
  }, [datePreset, queryKey, selectedLineId]);

  const loadNextPage = useCallback(async () => {
    if (loading || loadingMoreRef.current) return;
    if (items.length >= total) return;

    const expectedKey = queryKey;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const res = await fetchHistoryPage(datePreset, selectedLineId, page + 1);
      if (!mountedRef.current || queryKeyRef.current !== expectedKey) return;
      setItems((prev) => {
        const seen = new Set(prev.map((entry) => entry.linkageId));
        const additions = res.items.filter((entry) => !seen.has(entry.linkageId));
        return additions.length > 0 ? [...prev, ...additions] : prev;
      });
      setPage(res.page);
      setTotal(res.total);
    } catch (error) {
      if (!mountedRef.current || queryKeyRef.current !== expectedKey) return;
      setMoreError(describeHistoryLoadError(error));
    } finally {
      loadingMoreRef.current = false;
      if (mountedRef.current) setLoadingMore(false);
    }
  }, [datePreset, items.length, loading, page, queryKey, selectedLineId, total]);

  // Al llegar al final de la lista no se reintenta solo tras un error: lo pide el pie.
  const loadMore = useCallback(() => {
    if (moreError) return;
    void loadNextPage();
  }, [loadNextPage, moreError]);

  const toggleExpanded = useCallback((linkageId: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(linkageId)) next.delete(linkageId);
      else next.add(linkageId);
      return next;
    });
  }, []);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const retryLines = useCallback(() => setLinesAttempt((n) => n + 1), []);

  return {
    lines,
    linesError,
    retryLines,
    items,
    loading,
    loadError,
    retry,
    refreshing,
    refresh,
    loadingMore,
    moreError,
    loadMore,
    loadNextPage,
    expandedIds,
    toggleExpanded,
  };
}
