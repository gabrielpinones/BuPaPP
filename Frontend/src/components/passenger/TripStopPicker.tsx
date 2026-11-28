import { BellRing, Check } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useFocusRing } from '@/components/account/useFocusRing';
import { keyActivation } from '@/components/account/useKeyActivation';
import { Border, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { PendingTripStop, StopRequestItem } from '@/services/linksService';

export interface TripStopPickerProps {
  stops: PendingTripStop[];
  selectedStopId: number | null;
  openRequest: StopRequestItem | null;
  disabled?: boolean;
  onSelectStop: (stopId: number) => void;
}

const NODE_SIZE = 22;

export function TripStopPicker({
  stops,
  selectedStopId,
  openRequest,
  disabled = false,
  onSelectStop,
}: TripStopPickerProps) {
  const theme = useTheme();
  const isSelecting = openRequest === null;
  const heading = isSelecting ? 'Elige dónde bajas' : 'Paraderos pendientes';

  return (
    <View style={styles.section}>
      <Text role="heading" aria-level={2} style={[Type.label, { color: theme.textSecondary }]}>
        {heading}
      </Text>

      {stops.length === 0 ? (
        <Text style={[Type.body, { color: theme.textSecondary }]}>
          El bus ya llegó al último paradero del recorrido.
        </Text>
      ) : isSelecting ? (
        <View role="radiogroup" accessibilityLabel={heading} style={styles.list}>
          {stops.map((stop, index) => (
            <SelectableStopRow
              key={stop.tripStopId}
              stop={stop}
              isFirst={index === 0}
              isLast={index === stops.length - 1}
              selected={stop.stopId === selectedStopId}
              disabled={disabled}
              onSelect={() => onSelectStop(stop.stopId)}
            />
          ))}
        </View>
      ) : (
        <View style={styles.list}>
          {stops.map((stop, index) => {
            const isTarget = openRequest.stopId === stop.stopId;
            const badgeLabel =
              openRequest.status === 'NEXT' ? 'Próxima' : 'Solicitada';
            const BadgeIcon = openRequest.status === 'NEXT' ? BellRing : Check;

            return (
              <View
                key={stop.tripStopId}
                accessible
                accessibilityLabel={`${stop.name}, paradero ${stop.code}${isTarget ? `, ${badgeLabel}` : ''}`}
                style={[
                  styles.row,
                  {
                    backgroundColor: isTarget ? theme.surface : 'transparent',
                    borderColor: isTarget ? theme.border : 'transparent',
                  },
                ]}
              >
                <StopRail
                  isFirst={index === 0}
                  isLast={index === stops.length - 1}
                  highlighted={isTarget}
                  icon={isTarget ? (openRequest.status === 'NEXT' ? 'bell' : 'check') : null}
                />
                <Text
                  style={[
                    isTarget ? Type.bodyStrong : Type.body,
                    styles.name,
                    { color: theme.text },
                  ]}
                >
                  {stop.name}
                </Text>
                {isTarget ? (
                  <View
                    style={[
                      styles.badge,
                      {
                        backgroundColor: theme.backgroundSelected,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <BadgeIcon size={14} color={theme.textSelected} strokeWidth={2.5} aria-hidden />
                    <Text style={[Type.label, { color: theme.textSelected }]}>{badgeLabel}</Text>
                  </View>
                ) : (
                  <Text style={[Type.caption, styles.code, { color: theme.textSecondary }]}>
                    {stop.code}
                  </Text>
                )}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

function SelectableStopRow({
  stop,
  isFirst,
  isLast,
  selected,
  disabled,
  onSelect,
}: {
  stop: PendingTripStop;
  isFirst: boolean;
  isLast: boolean;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  const theme = useTheme();
  const { handlers, ringStyle } = useFocusRing();

  const activate = () => {
    if (!disabled) onSelect();
  };

  return (
    <Pressable
      role="radio"
      aria-checked={selected}
      accessibilityLabel={`${stop.name}, paradero ${stop.code}`}
      accessibilityState={{ checked: selected, selected, disabled }}
      disabled={disabled}
      onPress={activate}
      {...keyActivation(activate)}
      {...handlers}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: selected ? theme.backgroundSelected : 'transparent',
          borderColor: selected ? theme.border : 'transparent',
        },
        pressed && !disabled && styles.pressed,
        ringStyle,
      ]}
    >
      <StopRail
        isFirst={isFirst}
        isLast={isLast}
        highlighted={selected}
        icon={selected ? 'check' : null}
      />
      <Text
        style={[
          selected ? Type.bodyStrong : Type.body,
          styles.name,
          { color: selected ? theme.textSelected : theme.text },
        ]}
      >
        {stop.name}
      </Text>
      <Text
        style={[
          Type.caption,
          styles.code,
          { color: selected ? theme.textSelected : theme.textSecondary },
        ]}
      >
        {stop.code}
      </Text>
    </Pressable>
  );
}

function StopRail({
  isFirst,
  isLast,
  highlighted,
  icon,
}: {
  isFirst: boolean;
  isLast: boolean;
  highlighted: boolean;
  icon: 'check' | 'bell' | null;
}) {
  const theme = useTheme();

  return (
    <View aria-hidden style={styles.rail}>
      <View
        style={[styles.segment, { backgroundColor: isFirst ? 'transparent' : theme.border }]}
      />
      <View
        style={[
          styles.node,
          {
            backgroundColor: highlighted ? theme.primary : theme.background,
            borderColor: theme.border,
          },
        ]}
      >
        {icon === 'check' ? (
          <Check size={13} color={theme.onPrimary} strokeWidth={3} aria-hidden />
        ) : icon === 'bell' ? (
          <BellRing size={12} color={theme.onPrimary} strokeWidth={2.5} aria-hidden />
        ) : null}
      </View>
      <View
        style={[styles.segment, { backgroundColor: isLast ? 'transparent' : theme.border }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.two,
  },
  list: {
    gap: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: Spacing.three,
    minHeight: Touch.min + Spacing.two,
    paddingHorizontal: Spacing.two,
    borderRadius: Radius.md,
    borderWidth: Border.thin,
  },
  pressed: {
    transform: [{ scale: 0.99 }],
  },
  rail: {
    width: NODE_SIZE,
    alignItems: 'center',
  },
  segment: {
    flex: 1,
    width: Border.strong,
  },
  node: {
    width: NODE_SIZE,
    height: NODE_SIZE,
    borderRadius: NODE_SIZE / 2,
    borderWidth: Border.strong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    flex: 1,
    minWidth: 0,
    alignSelf: 'center',
    paddingVertical: Spacing.two,
  },
  code: {
    alignSelf: 'center',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two + 2,
    paddingVertical: Spacing.one,
    borderRadius: Radius.pill,
    borderWidth: Border.thin,
  },
});
