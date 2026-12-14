import type { LucideIcon } from 'lucide-react-native';
import type { ComponentRef, Ref } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { Border, Colors, Radius, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';

export type ButtonVariant = 'primary' | 'secondary' | 'text';

export interface ButtonProps {
  /** Ref del botón (React 19 lo recibe como prop); lo usa ConfirmDialog para enfocar la acción segura. */
  ref?: Ref<ComponentRef<typeof Pressable>>;
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: LucideIcon;
  /** Acción que borra o cierra algo. Siempre va en tarjeta smoke con texto y borde rojos. */
  destructive?: boolean;
  disabled?: boolean;
  /** Muestra un spinner, mantiene el ancho e ignora los toques. */
  loading?: boolean;
  /** Texto mientras carga, p. ej. «Vinculando…». Si falta se mantiene `label`. */
  loadingLabel?: string;
  /** Texto secundario bajo el botón. Úsalo para decir por qué no se puede usar. */
  hint?: string;
  /** Nombre accesible cuando el texto visible se repite en la pantalla. Debe empezar con `label`. */
  accessibilityLabel?: string;
  /** 'notice': el botón está sobre una tarjeta smoke en los dos temas (diálogos). */
  surface?: 'theme' | 'notice';
  /** Se estira al ancho disponible (por defecto) o se ajusta al contenido. */
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  ref,
  label,
  onPress,
  variant = 'primary',
  icon: Icon,
  destructive = false,
  disabled = false,
  loading = false,
  loadingLabel,
  hint,
  accessibilityLabel,
  surface = 'theme',
  fullWidth = true,
  style,
}: ButtonProps) {
  const themeColors = useTheme();
  const c = surface === 'notice' ? Colors.light : themeColors;
  const { handlers, ringStyle } = useKeyboardFocusRing(c.border);
  const inactive = disabled || loading;

  let background: string = c.primary;
  let foreground: string = c.onPrimary;
  let borderColor: string | undefined;
  let borderWidth = 0;
  let borderStyle: 'solid' | 'dashed' = 'solid';

  if (variant === 'secondary') {
    background = c.surface;
    foreground = c.text;
    borderColor = c.border;
    borderWidth = Border.thin;
  } else if (variant === 'text') {
    background = 'transparent';
    foreground = c.text;
  }
  if (destructive) {
    background = c.noticeSurface;
    foreground = c.error;
    borderColor = c.error;
    borderWidth = Border.strong;
  }
  // Deshabilitado sin opacidad: se distingue por la forma (borde discontinuo y sin relleno fuerte).
  if (disabled) {
    background = c.surface;
    foreground = c.text;
    borderColor = c.border;
    borderWidth = Border.thin;
    borderStyle = 'dashed';
  }

  const shownLabel = loading && loadingLabel ? loadingLabel : label;

  return (
    <View style={[fullWidth ? styles.fullWidth : styles.auto, style]}>
      <Pressable
        ref={ref}
        role="button"
        accessibilityLabel={loading && loadingLabel ? loadingLabel : (accessibilityLabel ?? label)}
        accessibilityHint={hint}
        accessibilityState={{ disabled: inactive, busy: loading }}
        disabled={inactive}
        onPress={onPress}
        {...handlers}
        style={({ pressed }) => [
          styles.base,
          {
            backgroundColor: background,
            borderColor,
            borderWidth,
            borderStyle,
            minHeight: variant === 'text' ? Touch.min : Touch.min + 4,
          },
          pressed && styles.pressed,
          ringStyle,
        ]}
      >
        {loading ? (
          <ActivityIndicator size="small" color={foreground} />
        ) : Icon ? (
          <Icon size={22} color={foreground} strokeWidth={2} aria-hidden />
        ) : null}
        <Text style={[Type.bodyStrong, styles.label, { color: foreground }]}>{shownLabel}</Text>
      </Pressable>
      {hint ? <Text style={[Type.caption, styles.hint, { color: c.textSecondary }]}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fullWidth: { alignSelf: 'stretch' },
  auto: { alignSelf: 'flex-start' },
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: Radius.pill,
  },
  pressed: { transform: [{ scale: 0.98 }] },
  label: { flexShrink: 1, textAlign: 'center' },
  hint: { marginTop: 6, textAlign: 'center' },
});
