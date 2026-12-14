import { useCallback, useEffect, useState } from 'react';

import {
  addFavoriteLine,
  addFavoriteStop,
  getFavorites,
  removeFavoriteLine,
  removeFavoriteStop,
} from '@/services/meService';
import { useSession } from '@/services/session';

import { messageFor } from './errors';

/**
 * Favoritos de la cuenta. Un invitado no los tiene (el backend los reserva a cuentas): `isUser` es
 * false, nunca se llama a la API y la pantalla debe explicar que necesita cuenta.
 * El cambio es optimista: si la API falla, se revierte y queda `error`.
 */
export function useFavorites() {
  const { status } = useSession();
  const isUser = status === 'user';
  const [lineIds, setLineIds] = useState<ReadonlySet<number>>(new Set());
  const [stopIds, setStopIds] = useState<ReadonlySet<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isUser) return;
    let active = true;
    getFavorites()
      .then((data) => {
        if (!active) return;
        setLineIds(new Set(data.lines.map((line) => line.id)));
        setStopIds(new Set(data.stops.map((stop) => stop.id)));
      })
      .catch(() => {
        // Sin la lista la estrella queda vacía: guardar sigue funcionando.
      });
    return () => {
      active = false;
    };
  }, [isUser]);

  const toggle = useCallback(
    async (
      id: number,
      ids: ReadonlySet<number>,
      setIds: (next: ReadonlySet<number>) => void,
      add: (id: number) => Promise<unknown>,
      remove: (id: number) => Promise<unknown>,
    ) => {
      const was = ids.has(id);
      const next = new Set(ids);
      if (was) next.delete(id);
      else next.add(id);
      setIds(next);
      setBusy(true);
      setError(null);
      try {
        await (was ? remove(id) : add(id));
      } catch (e) {
        setIds(ids);
        setError(messageFor(e, 'favorito'));
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const toggleLine = useCallback(
    (id: number) => toggle(id, lineIds, setLineIds, addFavoriteLine, removeFavoriteLine),
    [toggle, lineIds],
  );
  const toggleStop = useCallback(
    (id: number) => toggle(id, stopIds, setStopIds, addFavoriteStop, removeFavoriteStop),
    [toggle, stopIds],
  );

  return {
    isUser,
    busy,
    error,
    hasLine: (id: number) => lineIds.has(id),
    hasStop: (id: number) => stopIds.has(id),
    toggleLine,
    toggleStop,
  };
}
