import {
  TabList,
  Tabs,
  TabSlot,
  TabTrigger,
  type TabTriggerSlotProps,
} from 'expo-router/ui';
import { Bell, Bus, Map, Route, type LucideIcon } from 'lucide-react-native';
import type { ComponentRef, Ref } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { useUnreadCount, useUnreadSync } from '@/components/notices';
import { Border, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';

const SIDEBAR_BREAKPOINT = 640;

interface WebTabButtonProps extends Omit<TabTriggerSlotProps, 'ref'> {
  ref?: Ref<ComponentRef<typeof Pressable>>;
  icon: LucideIcon;
  label: string;
  badgeText?: string;
  isWide: boolean;
}

function WebTabButton({
  ref,
  icon: Icon,
  label,
  badgeText,
  isWide,
  isFocused = false,
  href: _href,
  style,
  onFocus,
  onBlur,
  accessibilityLabel,
  ...rest
}: WebTabButtonProps) {
  const theme = useTheme();
  const { handlers, ringStyle } = useKeyboardFocusRing();

  return (
    <Pressable
      ref={ref}
      {...rest}
      role="link"
      {...(isFocused ? ({ 'aria-current': 'page' } as object) : {})}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: isFocused }}
      onFocus={(event) => {
        handlers.onFocus(event);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        handlers.onBlur(event);
        onBlur?.(event);
      }}
      style={(state) => [
        typeof style === 'function' ? style(state) : style,
        isWide ? styles.tabWide : styles.tabCompact,
        state.pressed && styles.pressed,
        ringStyle,
      ]}
    >
      <View style={styles.iconWrapper}>
        <View
          aria-hidden
          style={[
            isWide ? styles.pillWide : styles.pillCompact,
            {
              backgroundColor: isFocused ? theme.surface : 'transparent',
              borderColor: isFocused ? theme.border : 'transparent',
            },
          ]}
        >
          <Icon color={theme.text} size={21} strokeWidth={isFocused ? 2.25 : 2} />
        </View>
        {!isWide && badgeText ? (
          <View
            aria-hidden
            style={[
              styles.badgeOverlay,
              {
                backgroundColor: theme.primary,
                borderColor: theme.background,
              },
            ]}
          >
            <Text style={[styles.badgeText, { color: theme.onPrimary }]}>{badgeText}</Text>
          </View>
        ) : null}
      </View>

      <Text
        numberOfLines={1}
        style={[
          isWide ? styles.tabTextWide : styles.tabTextCompact,
          { color: theme.text, fontWeight: isFocused ? '700' : '400' },
        ]}
      >
        {label}
      </Text>

      {isWide && badgeText ? (
        <View
          aria-hidden
          style={[
            styles.badgeInline,
            {
              backgroundColor: theme.primary,
              borderColor: theme.background,
            },
          ]}
        >
          <Text style={[styles.badgeText, { color: theme.onPrimary }]}>{badgeText}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export default function AppTabs() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const isWide = width >= SIDEBAR_BREAKPOINT;

  useUnreadSync();
  const unreadCount = useUnreadCount();
  const badgeText =
    unreadCount > 0 ? (unreadCount > 99 ? '99+' : String(unreadCount)) : undefined;
  const avisosAccessibilityLabel =
    unreadCount > 0 ? `Avisos, ${unreadCount} sin leer` : 'Avisos';

  return (
    // Tabs solo registra los TabTrigger de un TabList que sea hijo directo.
    <Tabs style={[styles.container, isWide ? styles.containerWide : styles.containerCompact]}>
      <TabList
        role="navigation"
        accessibilityLabel="Navegación principal"
        style={[
          isWide ? styles.sidebar : styles.bottomBar,
          {
            backgroundColor: theme.background,
            borderColor: theme.border,
          },
        ]}
      >
        {isWide ? (
          <Text style={[Type.title, styles.brand, { color: theme.text }]}>VoyBus</Text>
        ) : null}

        <TabTrigger name="home" href="/home" asChild>
          <WebTabButton icon={Map} label="Mapa" isWide={isWide} />
        </TabTrigger>

        <TabTrigger name="explore" href="/explore" asChild>
          <WebTabButton icon={Route} label="Líneas" isWide={isWide} />
        </TabTrigger>

        <TabTrigger name="viaje" href="/viaje" asChild>
          <WebTabButton icon={Bus} label="Viaje" isWide={isWide} />
        </TabTrigger>

        <TabTrigger name="avisos" href="/avisos" asChild>
          <WebTabButton
            icon={Bell}
            label="Avisos"
            badgeText={badgeText}
            accessibilityLabel={avisosAccessibilityLabel}
            isWide={isWide}
          />
        </TabTrigger>
      </TabList>

      <View style={styles.content}>
        <TabSlot style={styles.slot} />
      </View>
    </Tabs>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  containerWide: {
    flexDirection: 'row',
  },
  containerCompact: {
    flexDirection: 'column-reverse',
  },
  sidebar: {
    width: 212,
    flexDirection: 'column',
    justifyContent: 'flex-start',
    paddingTop: Spacing.four,
    paddingHorizontal: Spacing.two + Spacing.one,
    gap: Spacing.two,
    borderRightWidth: Border.thin,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one + Spacing.half,
    borderTopWidth: Border.thin,
  },
  brand: {
    paddingHorizontal: Spacing.two + Spacing.one,
    paddingVertical: Spacing.two,
    marginBottom: Spacing.two,
  },
  tabWide: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: Spacing.two + Spacing.one,
    minHeight: Touch.min,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.two,
    borderRadius: Radius.md,
  },
  tabCompact: {
    flex: 1,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.half,
    minHeight: Touch.min,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.one,
    borderRadius: Radius.md,
  },
  iconWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillWide: {
    width: 44,
    height: 32,
    borderRadius: Radius.pill,
    borderWidth: Border.thin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillCompact: {
    width: 56,
    height: 32,
    borderRadius: Radius.pill,
    borderWidth: Border.thin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabTextWide: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
  },
  tabTextCompact: {
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
  },
  badgeOverlay: {
    position: 'absolute',
    top: -4,
    right: -2,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: Radius.pill,
    borderWidth: Border.strong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeInline: {
    minWidth: 24,
    height: 24,
    paddingHorizontal: 6,
    borderRadius: Radius.pill,
    borderWidth: Border.strong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
  },
  pressed: {
    transform: [{ scale: 0.98 }],
  },
  content: {
    flex: 1,
    minWidth: 0,
  },
  // TabSlot trae flexShrink 0 y base auto: crecería al alto de una lista larga y la pantalla
  // perdería su propio scroll (el body no desplaza).
  slot: {
    flexShrink: 1,
    flexBasis: 0,
  },
});
