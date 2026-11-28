import { useSyncExternalStore } from 'react';
import { useColorScheme as useRNColorScheme } from 'react-native';

import { getColorSchemeChoice, subscribeColorSchemeChoice } from './color-scheme-store';

// El tema elegido por la persona (setColorSchemeChoice) manda sobre el del sistema.
export function useColorScheme() {
  const system = useRNColorScheme();
  const choice = useSyncExternalStore(subscribeColorSchemeChoice, getColorSchemeChoice);

  return choice === 'auto' ? system : choice;
}
