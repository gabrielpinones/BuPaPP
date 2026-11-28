import { useSyncExternalStore } from 'react';
import { useColorScheme as useRNColorScheme } from 'react-native';

import { getColorSchemeChoice, subscribeColorSchemeChoice } from './color-scheme-store';

const subscribe = () => () => {};

/**
 * En web con render estático el esquema se calcula en el cliente: en el servidor
 * (y en la primera hidratación) se usa 'light'. El tema elegido por la persona
 * (setColorSchemeChoice) manda sobre el del sistema.
 */
export function useColorScheme() {
  const hasHydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const colorScheme = useRNColorScheme();
  const choice = useSyncExternalStore(
    subscribeColorSchemeChoice,
    getColorSchemeChoice,
    () => 'auto' as const,
  );

  if (!hasHydrated) return 'light';
  return choice === 'auto' ? colorScheme : choice;
}
