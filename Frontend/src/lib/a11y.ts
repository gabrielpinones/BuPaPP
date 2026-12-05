import type { ComponentRef } from 'react';
import { AccessibilityInfo, findNodeHandle, Platform, type Pressable, type View } from 'react-native';

/** Mueve el foco: `focus()` en web y foco del lector de pantalla en nativo. */
export function focusNode(node: ComponentRef<typeof Pressable> | ComponentRef<typeof View> | null) {
  if (!node) return;
  if (Platform.OS === 'web') {
    (node as unknown as { focus?: () => void }).focus?.();
  } else {
    const handle = findNodeHandle(node);
    if (handle) AccessibilityInfo.setAccessibilityFocus(handle);
  }
}

/**
 * Teclado en web: react-native-web solo activa con la barra espaciadora los Pressable que no son
 * role="button" (Enter ya lo convierte en onPress al soltar la tecla), así que un interruptor o una
 * opción necesitan atender solo el Espacio. `onKeyDown` no está en los tipos de React Native, por eso
 * se entrega como objeto para esparcir.
 */
export function keyActivation(onActivate: () => void) {
  return {
    onKeyDown: (event: { key: string; repeat?: boolean; preventDefault: () => void }) => {
      if (event.key !== ' ') return;
      event.preventDefault();
      if (!event.repeat) onActivate();
    },
  } as object;
}
