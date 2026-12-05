import { BellRing } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui';
import { Border, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { PendingTripStop, StopRequestItem } from '@/services/linksService';

export interface TripActionsProps {
  openRequest: StopRequestItem | null;
  selectedStop: PendingTripStop | null;
  submitting: boolean;
  cancelling: boolean;
  onRequest: () => void;
  onCancel: () => void;
}

/** Pie del panel: segundo paso de la solicitud (pedir la parada elegida) o su cancelación. */
export function TripActions({
  openRequest,
  selectedStop,
  submitting,
  cancelling,
  onRequest,
  onCancel,
}: TripActionsProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: theme.background,
          borderTopColor: theme.border,
          paddingBottom: Math.max(Spacing.three, insets.bottom),
        },
      ]}
    >
      {openRequest?.status === 'SENT' ? (
        <Button
          variant="secondary"
          label="Cancelar solicitud"
          loading={cancelling}
          loadingLabel="Cancelando…"
          onPress={onCancel}
        />
      ) : (
        <Button
          label={selectedStop ? `Solicitar parada en ${selectedStop.name}` : 'Solicitar parada'}
          icon={BellRing}
          disabled={!selectedStop}
          hint={!selectedStop ? 'Elige una parada para poder solicitarla.' : undefined}
          loading={submitting}
          loadingLabel="Enviando solicitud…"
          onPress={onRequest}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two + 4,
    borderTopWidth: Border.thin,
  },
});
