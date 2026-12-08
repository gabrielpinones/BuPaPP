import { useCallback, useState } from 'react';
import { Platform, type PressableProps } from 'react-native';

import { Border } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

let lastInputWasKeyboard = false;
let listenersAttached = false;

function ensureInputModalityListeners() {
  if (listenersAttached || Platform.OS !== 'web' || typeof window === 'undefined') return;
  listenersAttached = true;

  window.addEventListener(
    'keydown',
    (event) => {
      if (event.metaKey || event.altKey || event.ctrlKey) return;
      lastInputWasKeyboard = true;
    },
    true,
  );

  const markPointer = () => {
    lastInputWasKeyboard = false;
  };
  window.addEventListener('pointerdown', markPointer, true);
  window.addEventListener('mousedown', markPointer, true);
  window.addEventListener('touchstart', markPointer, true);
}

interface FocusVisibleCandidate {
  matches?: (selector: string) => boolean;
}

function isKeyboardFocusEvent(event: unknown): boolean {
  if (Platform.OS !== 'web') return true;
  if (event && typeof event === 'object') {
    const candidate =
      ((event as { currentTarget?: FocusVisibleCandidate }).currentTarget) ??
      ((event as { target?: FocusVisibleCandidate }).target);
    if (candidate && typeof candidate.matches === 'function') {
      try {
        return candidate.matches(':focus-visible');
      } catch {
        // Respaldo a la última modalidad de entrada.
      }
    }
  }
  return lastInputWasKeyboard;
}

/** Anillo de foco visible solo con navegación por teclado (:focus-visible en web). */
export function useKeyboardFocusRing(color?: string) {
  ensureInputModalityListeners();
  const theme = useTheme();
  const [focused, setFocused] = useState(false);

  const onFocus = useCallback<NonNullable<PressableProps['onFocus']>>((event) => {
    setFocused(isKeyboardFocusEvent(event));
  }, []);

  const onBlur = useCallback<NonNullable<PressableProps['onBlur']>>(() => {
    setFocused(false);
  }, []);

  return {
    handlers: { onFocus, onBlur },
    ringStyle: focused
      ? ({
          outlineWidth: Border.focus,
          outlineStyle: 'solid',
          outlineColor: color ?? theme.border,
          outlineOffset: 2,
        } as const)
      : undefined,
  };
}
