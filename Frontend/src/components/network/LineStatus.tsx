import { CircleAlert, CircleCheck, Clock, type LucideIcon } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { Border, Radius, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export interface LineStatusProps {
  status: 'ACTIVE' | 'SUSPENDED';
  inServiceNow: boolean;
}

/** Estado de la línea en una píldora smoke con borde, ícono y texto (nunca solo color). */
export function LineStatus({ status, inServiceNow }: LineStatusProps) {
  const theme = useTheme();

  let Icon: LucideIcon = Clock;
  let label = 'Fuera de horario';
  let accent: string = theme.noticeText;
  if (status === 'SUSPENDED') {
    Icon = CircleAlert;
    label = 'Suspendida';
    accent = theme.error;
  } else if (inServiceNow) {
    Icon = CircleCheck;
    label = 'En servicio';
    accent = theme.success;
  }

  return (
    <View style={[styles.pill, { backgroundColor: theme.noticeSurface, borderColor: theme.noticeBorder }]}>
      <Icon size={18} color={accent} strokeWidth={2} aria-hidden />
      <Text style={[Type.label, { color: accent }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    minHeight: 32,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderWidth: Border.thin,
    borderRadius: Radius.pill,
  },
});
