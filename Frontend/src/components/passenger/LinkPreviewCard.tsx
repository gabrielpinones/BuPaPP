import { StyleSheet, Text, View } from 'react-native';

import { LineCode } from '@/components/network/LineCode';
import { formatDirectionSubtitle, formatVehicleLabel } from '@/components/passenger/errors';
import { useLineDetailCached } from '@/components/passenger/use-active-trip';
import { Button, Card } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { LinkPreview } from '@/services/linksService';

export interface LinkPreviewCardProps {
  preview: LinkPreview;
  linking: boolean;
  onConfirm: () => void;
  /** Solo al escanear: vuelve a la cámara. */
  onScanAnother?: () => void;
}

/** Bus encontrado por código o QR, para confirmarlo antes de vincularse. */
export function LinkPreviewCard({ preview, linking, onConfirm, onScanAnother }: LinkPreviewCardProps) {
  const theme = useTheme();
  const lineDetail = useLineDetailCached(preview.trip.line.id);

  return (
    <Card>
      <View style={styles.header}>
        <LineCode code={preview.trip.line.code} color={lineDetail?.color ?? ''} />
        <View style={styles.headerTexts}>
          <Text role="heading" aria-level={2} style={[Type.heading, { color: theme.text }]}>
            {formatVehicleLabel(preview.trip.vehicleIdentifier)}
          </Text>
          <Text style={[Type.body, { color: theme.textSecondary }]}>
            {formatDirectionSubtitle(preview.trip.direction, preview.trip.line.name, lineDetail)}
          </Text>
        </View>
      </View>

      <Text style={[Type.body, styles.question, { color: theme.text }]}>
        ¿Es el bus en que vas? Al vincularte podrás pedir tu parada.
      </Text>

      <View style={styles.buttons}>
        <Button
          label="Vincularme al bus"
          loading={linking}
          loadingLabel="Vinculando…"
          onPress={onConfirm}
        />
        {onScanAnother ? (
          <Button
            variant="secondary"
            label="Escanear otro código"
            disabled={linking}
            onPress={onScanAnother}
          />
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.three,
  },
  headerTexts: {
    flex: 1,
    minWidth: 140,
    gap: Spacing.half,
  },
  question: {
    marginTop: Spacing.one,
  },
  buttons: {
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
});
