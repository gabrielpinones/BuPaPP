import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '@/services/api';

import { networkErrorText } from './networkRules';

export type Notice = { kind: 'success' | 'error'; text: string };
export type Confirm = { title: string; message?: string; confirmLabel: string; onConfirm: () => void };
// El contenido se conserva al cerrar para que el diálogo no quede vacío durante su animación.
type ConfirmState = (Confirm & { open: boolean }) | null;

const errorText = (e: unknown) =>
  e instanceof ApiError
    ? networkErrorText(e.code, e.message)
    : 'Ocurrió un error inesperado. Inténtalo de nuevo.';

// Acciones del panel de red: una a la vez, con aviso de resultado y diálogo de confirmación.
// onError devuelve true si atendió el error (por ejemplo, un 409 que pide confirmar con force).
export function usePanelAction() {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirmState] = useState<ConfirmState>(null);
  // Un doble toque antes del render no debe lanzar la misma acción dos veces.
  const busyRef = useRef(false);

  const askConfirm = useCallback(
    (next: Confirm | null) =>
      setConfirmState((prev) => (next ? { ...next, open: true } : prev && { ...prev, open: false })),
    [],
  );

  const run = async <T>(
    action: () => Promise<T>,
    success: string,
    onDone: (result: T) => void | Promise<void>,
    onError?: (e: unknown) => boolean,
  ): Promise<boolean> => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    setNotice(null);
    askConfirm(null);
    try {
      const result = await action();
      setNotice({ kind: 'success', text: success });
      await onDone(result);
      return true;
    } catch (e) {
      if (!onError?.(e)) setNotice({ kind: 'error', text: errorText(e) });
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return { notice, setNotice, busy, confirm, askConfirm, run };
}

export type Reloadable<T> = {
  data: T | null;
  error: string | null;
  reload: () => void;
  update: (fn: (data: T) => T) => void;
};

// Carga con recarga explícita. Mientras recarga se siguen mostrando los datos anteriores.
// reloadKey vuelve a cargar cuando cambia: va en las dependencias del efecto y no en un
// useCallback, porque el React Compiler descarta las dependencias que la función no lee.
export function useReloadable<T>(load: () => Promise<T>, reloadKey: unknown = null): Reloadable<T> {
  const [state, setState] = useState<{ data: T | null; error: string | null }>({
    data: null,
    error: null,
  });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    load()
      .then((data) => {
        if (active) setState({ data, error: null });
      })
      .catch((e) => {
        if (active) {
          setState((prev) => ({
            data: prev.data,
            error: e instanceof ApiError ? e.message : 'No se pudo cargar la información.',
          }));
        }
      });
    return () => {
      active = false;
    };
  }, [load, version, reloadKey]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const update = useCallback(
    (fn: (data: T) => T) => setState((prev) => (prev.data ? { ...prev, data: fn(prev.data) } : prev)),
    [],
  );
  return { ...state, reload, update };
}
