import { Appearance, Platform } from 'react-native';

export type ColorSchemeChoice = 'light' | 'dark' | 'auto';

let choice: ColorSchemeChoice = 'auto';
const listeners = new Set<() => void>();

// Fija el tema de la app: claro, oscuro o el del sistema ('auto'). En nativo
// también se avisa a Appearance para que lo sigan los componentes del sistema;
// react-native-web no tiene setColorScheme, así que en web el tema vive aquí.
export function setColorSchemeChoice(next: ColorSchemeChoice) {
  if (next === choice) return;
  choice = next;
  if (Platform.OS !== 'web') Appearance.setColorScheme(next);
  listeners.forEach((listener) => listener());
}

export function getColorSchemeChoice(): ColorSchemeChoice {
  return choice;
}

export function subscribeColorSchemeChoice(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
