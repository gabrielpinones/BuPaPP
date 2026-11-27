import { setColorSchemeChoice, type ColorSchemeChoice } from '@/hooks/color-scheme-store';

import { getPreferences, type ThemePreference } from './meService';
import { readItem, saveItem } from './storage';

const GUEST_THEME_KEY = 'voybus_guest_theme';

const CHOICES: Record<ThemePreference, ColorSchemeChoice> = {
  LIGHT: 'light',
  DARK: 'dark',
  AUTO: 'auto',
};

function isThemePreference(value: string | null): value is ThemePreference {
  return value === 'LIGHT' || value === 'DARK' || value === 'AUTO';
}

export function applyThemePreference(theme: ThemePreference) {
  setColorSchemeChoice(CHOICES[theme]);
}

// El invitado no tiene preferencias en el servidor: su tema vive en el teléfono.
export async function saveGuestThemePreference(theme: ThemePreference) {
  await saveItem(GUEST_THEME_KEY, theme);
  applyThemePreference(theme);
}

// Aplica el tema guardado: el de la cuenta (GET /me/preferences) o el del invitado.
export async function loadThemePreference(kind: 'user' | 'guest'): Promise<ThemePreference> {
  let theme: ThemePreference = 'AUTO';
  if (kind === 'user') {
    theme = (await getPreferences()).theme;
  } else {
    const stored = await readItem(GUEST_THEME_KEY);
    if (isThemePreference(stored)) theme = stored;
  }
  applyThemePreference(theme);
  return theme;
}
