import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError, type Paged } from '@/services/api';

import { mergeUnique, pagesToFetch } from './pagedRules';

interface PagedState<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  failedPage: number | null;
}

const errMessage = (e: unknown) =>
  e instanceof ApiError ? e.message : 'No se pudo cargar la información.';

const initialState = <T>(): PagedState<T> => ({
  items: [],
  page: 0,
  pageSize: 0,
  total: 0,
  loading: true,
  loadingMore: false,
  error: null,
  failedPage: null,
});

export function usePagedList<T>(
  fetchPage: (page: number) => Promise<Paged<T>>,
  keyOf?: (item: T) => string | number,
) {
  const [state, setState] = useState<PagedState<T>>(initialState);
  const [trackedFetch, setTrackedFetch] = useState(() => fetchPage);
  // Otra consulta (por ejemplo, otro filtro): las filas de la anterior no se muestran mientras carga.
  if (trackedFetch !== fetchPage) {
    setTrackedFetch(() => fetchPage);
    setState(initialState<T>());
  }
  // Solo cuenta la última consulta: una recarga descarta la página que venía en camino.
  const requestId = useRef(0);
  // Bloquea un segundo «Ver más» antes del siguiente render.
  const inFlight = useRef(false);
  // Una fila actuada salió de su posición en el servidor: la página siguiente quedó corrida.
  const drifted = useRef(false);
  // Los llamadores pasan una función nueva en cada render: no puede ser dependencia de load.
  const keyOfRef = useRef(keyOf);
  useEffect(() => {
    keyOfRef.current = keyOf;
  }, [keyOf]);

  // Pide las páginas en secuencia; con replace sustituye lo cargado y si no, se suma a ello.
  const load = useCallback(
    async (pages: number[], replace = false) => {
      const id = ++requestId.current;
      inFlight.current = true;
      if (replace) drifted.current = false;
      const fetched: T[] = [];
      let last: Paged<T> | null = null;
      try {
        for (const page of pages) {
          const res = await fetchPage(page);
          if (id !== requestId.current) return;
          fetched.push(...res.items);
          last = res;
        }
      } catch (e) {
        if (id !== requestId.current) return;
        inFlight.current = false;
        setState((prev) => ({
          ...prev,
          loading: false,
          loadingMore: false,
          error: errMessage(e),
          failedPage: pages[pages.length - 1],
        }));
        return;
      }
      if (!last) return;
      const { page, pageSize, total } = last;
      inFlight.current = false;
      drifted.current = false;
      setState((prev) => {
        const key = keyOfRef.current;
        let items = fetched;
        if (!replace) {
          items = key ? mergeUnique(prev.items, fetched, key) : [...prev.items, ...fetched];
        }
        return {
          items,
          page,
          pageSize,
          total,
          loading: false,
          loadingMore: false,
          error: null,
          failedPage: null,
        };
      });
    },
    [fetchPage],
  );

  useEffect(() => {
    void load([1], true);
    return () => {
      requestId.current += 1;
    };
  }, [load]);

  const hasMore = state.page > 0 && state.page * state.pageSize < state.total;

  const reload = useCallback(() => {
    setState((prev) => ({
      ...prev,
      loading: prev.items.length === 0,
      loadingMore: false,
      error: null,
      failedPage: null,
    }));
    return load([1], true);
  }, [load]);

  const loadMore = useCallback(() => {
    if (inFlight.current || !hasMore) return Promise.resolve();
    setState((prev) => ({ ...prev, loadingMore: true, error: null, failedPage: null }));
    return load(keyOf ? pagesToFetch(state.page, drifted.current) : [state.page + 1]);
  }, [hasMore, keyOf, load, state.page]);

  // Una acción sobre una fila no recarga la lista: con «Ver más» se perderían las páginas siguientes.
  const replaceItem = useCallback(
    (isTarget: (item: T) => boolean, next: T, options?: { moved?: boolean }) => {
      if (options?.moved) drifted.current = true;
      setState((prev) => ({
        ...prev,
        items: prev.items.map((item) => (isTarget(item) ? next : item)),
      }));
    },
    [],
  );

  // Quita una fila que dejó de cumplir el filtro de la lista (por ejemplo, un turno cancelado).
  const removeItem = useCallback((isTarget: (item: T) => boolean) => {
    drifted.current = true;
    setState((prev) => {
      const items = prev.items.filter((item) => !isTarget(item));
      return { ...prev, items, total: prev.total - (prev.items.length - items.length) };
    });
  }, []);

  const retry = useCallback(
    () => (state.failedPage === 1 ? reload() : loadMore()),
    [loadMore, reload, state.failedPage],
  );

  return {
    items: state.items,
    total: state.total,
    loading: state.loading,
    loadingMore: state.loadingMore,
    error: state.error,
    loadMore,
    reload,
    retry,
    replaceItem,
    removeItem,
    hasMore,
  };
}
