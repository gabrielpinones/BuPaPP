import { Trash2 } from 'lucide-react-native';
import { useCallback, useRef, type ComponentRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import ReanimatedSwipeable, {
  SwipeDirection,
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';
import { ReduceMotion, useReducedMotion } from 'react-native-reanimated';

import { Border, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';
import type { AppNotification } from '@/services/notificationsService';

import { formatRelativeNoticeTime } from './formatters';
import { getNoticeMeta, resolveNoticeHint, resolveNoticeRoute } from './noticeMeta';

export interface NoticeRowProps {
  notice: AppNotification;
  onOpen: (notice: AppNotification) => void;
  onDelete: (notice: AppNotification) => void;
  rowRef?: (node: ComponentRef<typeof Pressable> | null) => void;
}

export function NoticeRow({ notice, onOpen, onDelete, rowRef }: NoticeRowProps) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const swipeableRef = useRef<SwipeableMethods | null>(null);
  const deletedRef = useRef(false);
  const contentFocus = useKeyboardFocusRing();
  const deleteFocus = useKeyboardFocusRing();

  const { title, icon: Icon } = getNoticeMeta(notice.type);
  const isUnread = notice.readAt === null;
  const relativeTime = formatRelativeNoticeTime(notice.createdAt);
  const navigable = resolveNoticeRoute(notice) !== null;
  const hint = resolveNoticeHint(notice);

  const triggerDelete = useCallback(() => {
    if (deletedRef.current) return;
    deletedRef.current = true;
    if (reducedMotion) {
      swipeableRef.current?.reset();
    } else {
      swipeableRef.current?.close();
    }
    onDelete(notice);
  }, [notice, onDelete, reducedMotion]);

  const handleSwipeOpen = useCallback(
    (direction: SwipeDirection) => {
      if (direction === SwipeDirection.LEFT) {
        triggerDelete();
      }
    },
    [triggerDelete],
  );

  // Acción revelada al deslizar: oculta del árbol accesible para no duplicar el botón visible de borrar.
  const renderRightActions = useCallback(
    () => (
      <View
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.rightActions}
      >
        <Pressable
          accessible={false}
          tabIndex={-1}
          onPress={triggerDelete}
          style={({ pressed }) => [
            styles.swipeDelete,
            {
              backgroundColor: theme.noticeSurface,
              borderColor: theme.error,
            },
            pressed && styles.pressed,
          ]}
        >
          <Trash2 size={20} color={theme.error} strokeWidth={2} aria-hidden />
          <Text style={[Type.label, { color: theme.error }]}>Borrar</Text>
        </Pressable>
      </View>
    ),
    [theme.error, theme.noticeSurface, triggerDelete],
  );

  const accessibilityLabel = [
    isUnread ? 'No leído.' : null,
    `Aviso: ${title}.`,
    notice.message,
    relativeTime,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <ReanimatedSwipeable
      ref={swipeableRef}
      friction={1.5}
      rightThreshold={56}
      overshootRight={false}
      animationOptions={
        reducedMotion
          ? { reduceMotion: ReduceMotion.Always, duration: 1 }
          : { reduceMotion: ReduceMotion.System }
      }
      renderRightActions={renderRightActions}
      onSwipeableOpen={handleSwipeOpen}
      containerStyle={[styles.swipeContainer, { backgroundColor: theme.background }]}
    >
      <View
        style={[
          styles.row,
          { backgroundColor: theme.background, borderBottomColor: theme.border },
        ]}
      >
        <Pressable
          ref={rowRef}
          role={navigable ? 'link' : 'button'}
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={hint}
          onPress={() => onOpen(notice)}
          {...contentFocus.handlers}
          style={({ pressed }) => [
            styles.mainPress,
            pressed && styles.pressed,
            contentFocus.ringStyle,
          ]}
        >
          <View
            aria-hidden
            style={[
              styles.iconCircle,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Icon size={20} color={theme.text} strokeWidth={2} />
          </View>

          <View style={styles.texts}>
            <View style={styles.titleRow}>
              <Text
                style={[
                  isUnread ? Type.bodyStrong : Type.body,
                  styles.title,
                  { color: theme.text },
                ]}
              >
                {title}
              </Text>
              {isUnread ? (
                <View
                  aria-hidden
                  style={[styles.unreadDot, { backgroundColor: theme.primary }]}
                />
              ) : null}
            </View>
            <Text style={[Type.body, { color: theme.text }]}>{notice.message}</Text>
            {relativeTime ? (
              <Text style={[Type.caption, { color: theme.textSecondary }]}>
                {relativeTime}
              </Text>
            ) : null}
          </View>
        </Pressable>

        <Pressable
          role="button"
          accessibilityLabel={`Borrar aviso: ${title}`}
          onPress={triggerDelete}
          {...deleteFocus.handlers}
          style={({ pressed }) => [
            styles.deleteButton,
            pressed && styles.pressed,
            deleteFocus.ringStyle,
          ]}
        >
          <Trash2 size={20} color={theme.text} strokeWidth={2} aria-hidden />
        </Pressable>
      </View>
    </ReanimatedSwipeable>
  );
}

const styles = StyleSheet.create({
  swipeContainer: {
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderBottomWidth: Border.thin,
    paddingLeft: Spacing.three,
    paddingRight: Spacing.two,
    paddingVertical: Spacing.two + Spacing.one,
    gap: Spacing.one,
  },
  mainPress: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.three,
    minHeight: Touch.min,
    borderRadius: Radius.sm,
    paddingVertical: Spacing.one,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: Radius.pill,
    borderWidth: Border.thin,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.half,
  },
  texts: {
    flex: 1,
    minWidth: 0,
    gap: Spacing.one,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  title: {
    flex: 1,
    minWidth: 0,
  },
  unreadDot: {
    width: 10,
    height: 10,
    borderRadius: Radius.pill,
  },
  deleteButton: {
    minWidth: Touch.min,
    minHeight: Touch.min,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.pill,
  },
  rightActions: {
    justifyContent: 'center',
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.two,
  },
  swipeDelete: {
    flex: 1,
    minWidth: 88,
    minHeight: Touch.min,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderWidth: Border.strong,
    borderRadius: Radius.md,
  },
  pressed: {
    transform: [{ scale: 0.98 }],
  },
});
