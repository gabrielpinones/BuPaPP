import { CircleAlert, type LucideIcon } from 'lucide-react-native';
import { useEffect, useRef, type ComponentRef } from 'react';
import { AccessibilityInfo, findNodeHandle, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Border, Elevation, Radius, ScrimColor, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { Banner } from './Banner';
import { Button } from './Button';

export interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message?: string;
  /** Verbo y objeto: «Salir del bus», nunca «Aceptar». */
  confirmLabel: string;
  cancelLabel?: string;
  /** La confirmación es destructiva: botón rojo sobre tarjeta smoke arriba, y Cancelar (principal) con el foco inicial. */
  destructive?: boolean;
  icon?: LucideIcon;
  loading?: boolean;
  /** Si la acción falló, se muestra dentro del diálogo y se anuncia. */
  error?: string;
  onConfirm: () => void;
  /** Cancelar, Esc (web) y gesto o botón Atrás (Android). Tocar fuera no cierra. */
  onCancel: () => void;
}

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancelar',
  destructive = false,
  icon: Icon,
  loading = false,
  error,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const theme = useTheme();
  const safeRef = useRef<ComponentRef<typeof Pressable>>(null);

  // Foco inicial en la acción segura.
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      const node = safeRef.current;
      if (!node) return;
      if (Platform.OS === 'web') {
        (node as unknown as { focus?: () => void }).focus?.();
      } else {
        const handle = findNodeHandle(node);
        if (handle) AccessibilityInfo.setAccessibilityFocus(handle);
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [visible]);

  // Destructiva: Cancelar es el botón principal y recibe el foco. Si no, la principal es confirmar.
  const cancel = (
    <Button
      ref={destructive ? safeRef : undefined}
      label={cancelLabel}
      onPress={onCancel}
      surface="notice"
      variant={destructive ? 'primary' : 'secondary'}
      disabled={loading}
    />
  );
  const confirm = (
    <Button
      ref={destructive ? undefined : safeRef}
      label={confirmLabel}
      onPress={onConfirm}
      surface="notice"
      destructive={destructive}
      variant="primary"
      loading={loading}
    />
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onCancel}
    >
      <View style={[styles.scrim, { backgroundColor: ScrimColor }]}>
        <View
          role="alertdialog"
          aria-modal
          accessibilityViewIsModal
          accessibilityLabel={title}
          style={[
            styles.panel,
            Elevation.dialog,
            { backgroundColor: theme.noticeSurface, borderColor: theme.noticeBorder },
          ]}
        >
          {Icon ? <Icon size={32} color={theme.noticeText} strokeWidth={2} aria-hidden /> : null}
          <Text role="heading" style={[Type.title, { color: theme.noticeText }]}>
            {title}
          </Text>
          {message ? <Text style={[Type.body, { color: theme.noticeText }]}>{message}</Text> : null}
          {error ? <Banner variant="error" icon={CircleAlert} title={error} /> : null}
          <View style={styles.actions}>
            {destructive ? confirm : cancel}
            {destructive ? cancel : confirm}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  panel: {
    width: '100%',
    maxWidth: 420,
    padding: 24,
    gap: 12,
    borderWidth: Border.strong,
    borderRadius: Radius.lg,
  },
  actions: { gap: 12, marginTop: 8 },
});
