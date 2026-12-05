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
