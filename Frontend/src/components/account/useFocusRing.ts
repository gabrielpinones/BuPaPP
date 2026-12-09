<<<<<<< HEAD
import { useState } from 'react';

import { Border } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Anillo de foco visible para los Pressable propios (en web se ve con el teclado y con el ratón). */
export function useFocusRing() {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);

  return {
    handlers: {
      onFocus: () => setFocused(true),
      onBlur: () => setFocused(false),
    },
    ringStyle: focused
      ? ({
          outlineWidth: Border.focus,
          outlineStyle: 'solid',
          outlineColor: theme.border,
          outlineOffset: 2,
        } as const)
      : undefined,
  };
=======
import { useKeyboardFocusRing } from '@/components/notices/useKeyboardFocusRing';

/** Anillo de foco visible solo con teclado (:focus-visible en web, con respaldo de modalidad). */
export function useFocusRing() {
  return useKeyboardFocusRing();
>>>>>>> origin/front/pasajero
}
