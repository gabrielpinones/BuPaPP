import { Check, CircleAlert, X } from 'lucide-react-native';
import { useEffect, useId, useRef, type ComponentRef, type RefObject } from 'react';
import {
  AccessibilityInfo,
  findNodeHandle,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { keyActivation } from '@/components/account/useKeyActivation';
import { LineCode } from '@/components/network/LineCode';
import { Banner, Button } from '@/components/ui';
import { Border, Elevation, Radius, ScrimColor, Spacing, Touch, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { useKeyboardFocusRing } from './useKeyboardFocusRing';

export interface FilterOption<T extends string | number> {
  value: T;
  label: string;
  lineBadge?: { code: string; color: string };
}

export interface FilterDialogProps<T extends string | number> {
  visible: boolean;
  title: string;
  options: readonly FilterOption<T>[];
  value: T;
  onSelect: (value: T) => void;
  onClose: () => void;
  returnFocusRef?: RefObject<ComponentRef<typeof Pressable> | null>;
  error?: { title: string; message: string } | null;
  onRetry?: () => void;
}

function focusElement(node: ComponentRef<typeof Pressable> | null) {
  if (!node) return;
  if (Platform.OS === 'web') {
    (node as unknown as { focus?: () => void }).focus?.();
  } else {
    const handle = findNodeHandle(node);
    if (handle) AccessibilityInfo.setAccessibilityFocus(handle);
  }
}

interface FilterOptionRowProps<T extends string | number> {
  option: FilterOption<T>;
  selected: boolean;
  onPress: () => void;
  optionRef?: (node: ComponentRef<typeof Pressable> | null) => void;
}

function FilterOptionRow<T extends string | number>({
  option,
  selected,
  onPress,
  optionRef,
}: FilterOptionRowProps<T>) {
  const theme = useTheme();
  const { handlers, ringStyle } = useKeyboardFocusRing();

  return (
    <Pressable
      ref={optionRef}
      role="radio"
      aria-checked={selected}
      accessibilityState={{ checked: selected, selected }}
      accessibilityLabel={option.label}
      onPress={onPress}
      {...keyActivation(onPress)}
      {...handlers}
      style={({ pressed }) => [
        styles.option,
        {
          backgroundColor: selected ? theme.surface : theme.background,
          borderColor: theme.border,
          borderWidth: selected ? Border.focus : Border.thin,
        },
        pressed && styles.pressed,
        ringStyle,
      ]}
    >
      {option.lineBadge ? (
        <LineCode code={option.lineBadge.code} color={option.lineBadge.color} />
      ) : null}
      <Text
        style={[
          selected ? Type.bodyStrong : Type.body,
          styles.optionLabel,
          { color: theme.text },
        ]}
      >
        {option.label}
      </Text>
      {selected ? <Check size={22} color={theme.text} strokeWidth={2.5} aria-hidden /> : null}
    </Pressable>
  );
}

export function FilterDialog<T extends string | number>({
  visible,
  title,
  options,
  value,
  onSelect,
  onClose,
  returnFocusRef,
  error,
  onRetry,
}: FilterDialogProps<T>) {
  const theme = useTheme();
  const headingId = useId();
  const closeFocus = useKeyboardFocusRing();
  const selectedNodeRef = useRef<ComponentRef<typeof Pressable> | null>(null);
  const wasVisibleRef = useRef(false);

  useEffect(() => {
    if (visible) {
      wasVisibleRef.current = true;
      const timer = setTimeout(() => {
        focusElement(selectedNodeRef.current);
      }, 60);
      return () => clearTimeout(timer);
    }
    if (wasVisibleRef.current) {
      wasVisibleRef.current = false;
      const timer = setTimeout(() => {
        focusElement(returnFocusRef?.current ?? null);
      }, 40);
      return () => clearTimeout(timer);
    }
  }, [visible, returnFocusRef]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, onClose]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={[styles.scrim, { backgroundColor: ScrimColor }]}>
        <View
          role="dialog"
          aria-modal
          aria-labelledby={headingId}
          accessibilityViewIsModal
          accessibilityLabel={title}
          style={[
            styles.panel,
            Elevation.dialog,
            { backgroundColor: theme.background, borderColor: theme.border },
          ]}
        >
          <View style={styles.header}>
            <Text
              nativeID={headingId}
              role="heading"
              aria-level={1}
              style={[Type.title, styles.title, { color: theme.text }]}
            >
              {title}
            </Text>
            <Pressable
              role="button"
              accessibilityLabel="Cerrar"
              onPress={onClose}
              {...closeFocus.handlers}
              style={({ pressed }) => [
                styles.closeButton,
                pressed && styles.pressed,
                closeFocus.ringStyle,
              ]}
            >
              <X size={24} color={theme.text} strokeWidth={2} aria-hidden />
            </Pressable>
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <Banner
                variant="error"
                icon={CircleAlert}
                title={error.title}
                message={error.message}
              />
              {onRetry ? (
                <Button label="Reintentar" variant="secondary" onPress={onRetry} />
              ) : null}
            </View>
          ) : null}

          <ScrollView
            style={styles.list}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
          >
            <View role="radiogroup" accessibilityLabel={title} style={styles.group}>
              {options.map((option) => {
                const selected = option.value === value;
                return (
                  <FilterOptionRow
                    key={String(option.value)}
                    option={option}
                    selected={selected}
                    optionRef={
                      selected
                        ? (node) => {
                            selectedNodeRef.current = node;
                          }
                        : undefined
                    }
                    onPress={() => {
                      onSelect(option.value);
                      onClose();
                    }}
                  />
                );
              })}
            </View>
          </ScrollView>

          <Button label="Cerrar" variant="secondary" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
  },
  panel: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '85%',
    padding: Spacing.four,
    gap: Spacing.three,
    borderWidth: Border.strong,
    borderRadius: Radius.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  title: {
    flex: 1,
  },
  closeButton: {
    minWidth: Touch.min,
    minHeight: Touch.min,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.pill,
    marginRight: -Spacing.two,
  },
  errorBox: {
    gap: Spacing.two,
  },
  list: {
    flexShrink: 1,
  },
  listContent: {
    paddingVertical: Spacing.half,
  },
  group: {
    gap: Spacing.two,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: Touch.min,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.one,
    borderRadius: Radius.md,
  },
  optionLabel: {
    flex: 1,
    minWidth: 0,
  },
  pressed: {
    transform: [{ scale: 0.98 }],
  },
});
