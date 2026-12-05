import { Check, type LucideIcon } from 'lucide-react-native';
import {
  Pressable,
  Text,
  type PressableStateCallbackType,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { keyActivation } from '@/components/account/useKeyActivation';
import { useKeyboardFocusRing } from '@/components/notices/useKeyboardFocusRing';
import { Type } from '@/constants/theme';

export interface TabButtonProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  /** Color del texto y de los íconos. */
  color: string;
  /** Ícono cuando no está elegida; elegida siempre muestra ✓. */
  icon?: LucideIcon;
  iconSize?: number;
  numberOfLines?: number;
  /** Se suma a `Type.bodyStrong`. */
  labelStyle?: StyleProp<TextStyle>;
  /** El contenedor decide el layout (pastilla, segmento) y el estado presionado. */
  style: (state: PressableStateCallbackType) => StyleProp<ViewStyle>;
}

/** Pestaña de un `tablist`: ✓ y aria-selected (no depende del color), Espacio en web y anillo de foco con teclado. */
export function TabButton({
  label,
  selected,
  onPress,
  disabled,
  color,
  icon: Icon,
  iconSize = 20,
  numberOfLines,
  labelStyle,
  style,
}: TabButtonProps) {
  const { handlers, ringStyle } = useKeyboardFocusRing();

  return (
    <Pressable
      role="tab"
      aria-selected={selected}
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      {...keyActivation(onPress)}
      {...handlers}
      style={(state) => [style(state), ringStyle]}
    >
      {selected ? (
        <Check size={iconSize} color={color} strokeWidth={2.5} aria-hidden />
      ) : Icon ? (
        <Icon size={iconSize} color={color} strokeWidth={2} aria-hidden />
      ) : null}
      <Text numberOfLines={numberOfLines} style={[Type.bodyStrong, labelStyle, { color }]}>
        {label}
      </Text>
    </Pressable>
  );
}
