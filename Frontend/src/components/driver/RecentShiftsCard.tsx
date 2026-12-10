import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/ui';
import { Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';
import { getFinishedShifts, type Shift } from '@/services/driverService';

import { JustificationForm } from './JustificationForm';
import { isJustificationOpen } from './justification';

const dayFormat = new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: '2-digit' });
const timeFormat = new Intl.DateTimeFormat('es-CL', {
  hour: '2-digit',
  minute: '2-digit',
});

function shiftTitle(shift: Shift): string {
  const end = new Date(shift.actualEnd ?? shift.scheduledEnd);
  return `Turno del ${dayFormat.format(new Date(shift.scheduledStart))} · terminó ${timeFormat.format(end)}`;
}

function ShiftRow({
  shift,
  expanded,
  onToggle,
  onSaved,
}: {
  shift: Shift;
  expanded: boolean;
  onToggle: () => void;
  onSaved: () => void;
}) {
  const theme = useTheme();
  const focus = useKeyboardFocusRing();
  const Chevron = expanded ? ChevronUp : ChevronDown;
  const title = shiftTitle(shift);

  return (
    <View>
      <Pressable
        role="button"
        accessibilityLabel={title}
        aria-expanded={expanded}
        onPress={onToggle}
        {...focus.handlers}
        style={[styles.header, focus.ringStyle]}
      >
        <Text style={[Type.bodyStrong, styles.headerText, { color: theme.text }]}>{title}</Text>
        <Chevron size={22} color={theme.text} strokeWidth={2} aria-hidden />
      </Pressable>
      {expanded ? (
        <View style={styles.body}>
          <JustificationForm key={shift.id} shift={shift} onSaved={onSaved} />
        </View>
      ) : null}
    </View>
  );
}

export function RecentShiftsCard({ refreshKey }: { refreshKey: number }) {
  const theme = useTheme();
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [openId, setOpenId] = useState<number | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    getFinishedShifts()
      .then((items) => {
        if (active) setShifts(items.filter((s) => isJustificationOpen(s, Date.now())));
      })
      .catch(() => {
        if (active) setShifts([]);
      });
    return () => {
      active = false;
    };
  }, [refreshKey, reloadKey]);

  if (shifts.length === 0) return null;

  return (
    <Card>
      <Text
        role="heading"
        aria-level={2}
        style={[Type.heading, styles.title, { color: theme.text }]}
      >
        Turnos recientes
      </Text>
      {shifts.map((shift) => (
        <ShiftRow
          key={shift.id}
          shift={shift}
          expanded={openId === shift.id}
          onToggle={() => setOpenId(openId === shift.id ? null : shift.id)}
          onSaved={() => setReloadKey((k) => k + 1)}
        />
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { marginBottom: Spacing.one },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: Touch.min,
    borderRadius: Radius.sm,
  },
  headerText: { flex: 1 },
  body: { marginVertical: Spacing.two },
});
