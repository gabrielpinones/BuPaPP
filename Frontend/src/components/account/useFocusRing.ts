import { useKeyboardFocusRing } from '@/components/notices/useKeyboardFocusRing';

/** Anillo de foco visible solo con teclado (:focus-visible en web, con respaldo de modalidad). */
export function useFocusRing() {
  return useKeyboardFocusRing();
}
