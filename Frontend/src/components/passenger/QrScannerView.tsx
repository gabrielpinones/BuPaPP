import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { Flashlight, ScanLine } from 'lucide-react-native';
import { useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { BANNER_ICONS, Banner, Button, Card } from '@/components/ui';
import { Border, Palette, Radius, ScrimColor, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';

export interface QrScannerViewProps {
  active: boolean;
  onScanned: (rawValue: string) => void;
  onSwitchToCode: () => void;
}

const CORNER_SIZE = 36;

export function QrScannerView({ active, onScanned, onSwitchToCode }: QrScannerViewProps) {
  const theme = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [mountError, setMountError] = useState(false);
  const { handlers: torchFocusHandlers, ringStyle: torchRingStyle } = useKeyboardFocusRing();
  const isNative = Platform.OS !== 'web';
  const torchOn = active && isNative && torch;

  const handleBarcodeScanned = (result: BarcodeScanningResult) => {
    if (!active || !result.data) return;
    onScanned(result.data);
  };

  if (!permission) {
    return (
      <View style={styles.loadingBox}>
        <ActivityIndicator
          size="large"
          color={theme.primary}
          accessibilityLabel="Comprobando permiso de cámara"
        />
        <Text style={[Type.body, { color: theme.text }]}>Comprobando permiso de cámara…</Text>
      </View>
    );
  }

  if (mountError || (!permission.granted && !permission.canAskAgain)) {
    return (
      <View style={styles.fallbackBlock}>
        <Banner
          variant="stale"
          icon={BANNER_ICONS.stale}
          title="Sin acceso a la cámara."
          message={
            isNative
              ? 'Activa el permiso en los ajustes de tu teléfono o escribe el código del bus.'
              : 'Este navegador no permitió abrir la cámara. Escribe el código del bus para continuar.'
          }
        />
        <Button label="Escribir código" onPress={onSwitchToCode} />
        {isNative ? (
          <Button
            variant="secondary"
            label="Abrir ajustes"
            onPress={() => void Linking.openSettings()}
          />
        ) : null}
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <Card>
        <ScanLine size={28} color={theme.text} strokeWidth={2} aria-hidden />
        <Text role="heading" aria-level={2} style={[Type.heading, { color: theme.text }]}>
          Permite usar la cámara
        </Text>
        <Text style={[Type.body, { color: theme.textSecondary }]}>
          La usamos solo para leer el código QR pegado dentro del bus.
        </Text>
        <View style={styles.permissionActions}>
          <Button label="Permitir cámara" onPress={() => void requestPermission()} />
          <Button variant="secondary" label="Escribir código" onPress={onSwitchToCode} />
        </View>
      </Card>
    );
  }

  return (
    <View style={styles.wrapper}>
      <View
        style={[
          styles.viewport,
          {
            backgroundColor: Palette.ink,
            borderColor: theme.border,
          },
        ]}
      >
        {active ? (
          <CameraView
            active={active}
            facing="back"
            enableTorch={torchOn}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onMountError={() => setMountError(true)}
            onBarcodeScanned={handleBarcodeScanned}
            style={StyleSheet.absoluteFill}
          />
        ) : null}

        <View pointerEvents="box-none" style={[styles.overlay, { backgroundColor: ScrimColor }]}>
          <View aria-hidden style={styles.reticle}>
            <View style={[styles.corner, styles.topLeft]} />
            <View style={[styles.corner, styles.topRight]} />
            <View style={[styles.corner, styles.bottomLeft]} />
            <View style={[styles.corner, styles.bottomRight]} />
          </View>

          {isNative ? (
            <Pressable
              role="button"
              accessibilityLabel={torchOn ? 'Apagar linterna' : 'Encender linterna'}
              accessibilityState={{ selected: torchOn }}
              onPress={() => setTorch((prev) => !prev)}
              {...torchFocusHandlers}
              style={({ pressed }) => [
                styles.torchButton,
                {
                  backgroundColor: torchOn ? Palette.mist : Palette.smoke,
                  borderColor: Palette.ink,
                },
                pressed && styles.pressed,
                torchRingStyle,
              ]}
            >
              <Flashlight size={22} color={Palette.ink} strokeWidth={2} aria-hidden />
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={styles.captionBlock}>
        <Text role="heading" aria-level={2} style={[Type.heading, { color: theme.text }]}>
          Apunta al código QR del bus
        </Text>
        <Text style={[Type.body, { color: theme.textSecondary }]}>
          Está pegado dentro del bus, cerca de la puerta. Al leerlo te mostramos el bus para que
          confirmes.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: Spacing.three,
  },
  loadingBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.five,
    gap: Spacing.two,
  },
  fallbackBlock: {
    gap: Spacing.three,
  },
  permissionActions: {
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  viewport: {
    width: '100%',
    minHeight: 280,
    maxHeight: 360,
    aspectRatio: 1,
    alignSelf: 'center',
    borderRadius: Radius.lg,
    borderWidth: Border.thin,
    overflow: 'hidden',
  },
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
    gap: Spacing.four,
  },
  reticle: {
    width: 196,
    height: 196,
  },
  corner: {
    position: 'absolute',
    width: CORNER_SIZE,
    height: CORNER_SIZE,
    borderColor: Palette.smoke,
  },
  topLeft: {
    top: 0,
    left: 0,
    borderTopWidth: Border.focus + 1,
    borderLeftWidth: Border.focus + 1,
    borderTopLeftRadius: Radius.md,
  },
  topRight: {
    top: 0,
    right: 0,
    borderTopWidth: Border.focus + 1,
    borderRightWidth: Border.focus + 1,
    borderTopRightRadius: Radius.md,
  },
  bottomLeft: {
    bottom: 0,
    left: 0,
    borderBottomWidth: Border.focus + 1,
    borderLeftWidth: Border.focus + 1,
    borderBottomLeftRadius: Radius.md,
  },
  bottomRight: {
    bottom: 0,
    right: 0,
    borderBottomWidth: Border.focus + 1,
    borderRightWidth: Border.focus + 1,
    borderBottomRightRadius: Radius.md,
  },
  torchButton: {
    minWidth: Touch.min + 4,
    minHeight: Touch.min + 4,
    borderRadius: Radius.pill,
    borderWidth: Border.thin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    transform: [{ scale: 0.95 }],
  },
  captionBlock: {
    gap: Spacing.one,
  },
});
