import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { Card } from '@/components/ui';
import { Palette, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';

/** QR plegable para configurar la app de autenticación desde otro teléfono. Abierto de entrada en web. */
export function QrSection({ keyUri }: { keyUri: string }) {
  const theme = useTheme();
  const [showQr, setShowQr] = useState(Platform.OS === 'web');
  const qrFocus = useKeyboardFocusRing();

  return (
    <View style={styles.qrSection}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: showQr }}
        onPress={() => setShowQr((open) => !open)}
        {...qrFocus.handlers}
        style={({ pressed }) => [
          styles.qrToggle,
          pressed && styles.qrTogglePressed,
          qrFocus.ringStyle,
        ]}
      >
        <Text style={[Type.bodyStrong, styles.flex, { color: theme.text }]}>
          ¿Usas otro dispositivo?
        </Text>
        {showQr ? (
          <ChevronUp size={20} color={theme.text} strokeWidth={2} aria-hidden />
        ) : (
          <ChevronDown size={20} color={theme.text} strokeWidth={2} aria-hidden />
        )}
      </Pressable>
      {showQr ? (
        <Card>
          <Text style={[Type.body, { color: theme.text }]}>
            Escanéalo con la app de autenticación de tu otro teléfono.
          </Text>
          {/* El QR mantiene contraste fijo (ink sobre smoke) en ambos temas para escanearse sin fallos. */}
          <View style={styles.qrFrame}>
            <View
              accessible
              accessibilityRole="image"
              accessibilityLabel="Código QR de configuración para tu app de autenticación"
              style={styles.qrBox}
            >
              <QRCode
                value={keyUri}
                size={200}
                color={Palette.ink}
                backgroundColor={Palette.smoke}
                quietZone={12}
              />
            </View>
          </View>
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  qrSection: { gap: Spacing.two },
  qrToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    minHeight: Touch.min,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.one,
    borderRadius: Radius.sm,
  },
  qrTogglePressed: { transform: [{ scale: 0.99 }] },
  qrFrame: { alignItems: 'center', paddingVertical: Spacing.two },
  qrBox: { backgroundColor: Palette.smoke, borderRadius: Radius.sm, overflow: 'hidden' },
});
