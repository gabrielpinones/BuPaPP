import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { Button, ConfirmDialog } from '@/components/ui';
import { Radius, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { buildLinkQrValue } from '@/services/linksService';

interface VehicleQrCardProps {
  linkCode: string;
  identifier: string;
  busy: boolean;
  onRegenerate: () => void;
}

export function VehicleQrCard({ linkCode, identifier, busy, onRegenerate }: VehicleQrCardProps) {
  const theme = useTheme();
  const [confirming, setConfirming] = useState(false);

  return (
    <View style={styles.root}>
      {/* Blanco y negro fijos en ambos temas: el QR se imprime y se pega en el bus. */}
      <View
        accessible
        role="img"
        accessibilityLabel={`QR del vehículo ${identifier}, código ${linkCode}`}
        style={styles.qrBox}
      >
        <QRCode
          value={buildLinkQrValue(linkCode)}
          size={180}
          color="#000000"
          backgroundColor="#FFFFFF"
        />
      </View>
      <Text selectable style={[Type.heading, { color: theme.text }]}>
        {linkCode}
      </Text>
      <Text style={[Type.caption, styles.caption, { color: theme.textSecondary }]}>
        Los pasajeros escanean este QR o escriben el código para vincularse.
      </Text>
      <Button
        label="Regenerar código"
        variant="secondary"
        disabled={busy}
        fullWidth={false}
        onPress={() => setConfirming(true)}
      />
      <ConfirmDialog
        visible={confirming}
        title={`¿Regenerar el código de ${identifier}?`}
        message="El QR impreso en el bus dejará de servir y habrá que reemplazarlo."
        confirmLabel="Regenerar código"
        onConfirm={() => {
          setConfirming(false);
          onRegenerate();
        }}
        onCancel={() => setConfirming(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', gap: Spacing.two },
  qrBox: { backgroundColor: '#FFFFFF', padding: Spacing.three, borderRadius: Radius.md },
  caption: { textAlign: 'center' },
});
