import { StyleSheet, Text, View } from 'react-native';

import { Banner, BANNER_ICONS, Button } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import type { TripGpsState } from './use-trip-gps';

export interface GpsStatusProps {
  state: TripGpsState;
  onRetryPermission: () => void;
}

const hhmmss = (ms: number) =>
  new Date(ms).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

const pendingLabel = (n: number) => (n === 1 ? '1 posición por enviar' : `${n} posiciones por enviar`);

/** Estado del envío de GPS del viaje en curso. */
export function GpsStatus({ state, onRetryPermission }: GpsStatusProps) {
  const theme = useTheme();
  const caption = [Type.caption, { color: theme.textSecondary }];

  switch (state.status) {
    case 'idle':
      return null;
    case 'requesting':
      return (
        <Text style={caption} accessibilityLiveRegion="polite">
          Pidiendo permiso de ubicación…
        </Text>
      );
    case 'denied':
      return (
        <View style={styles.stack}>
          <Banner
            variant="error"
            icon={BANNER_ICONS.error}
            title="Ubicación desactivada"
            message="Los pasajeros no ven el bus mientras no compartas tu ubicación."
          />
          <Button label="Permitir ubicación" onPress={onRetryPermission} />
        </View>
      );
    case 'unavailable':
      return (
        <View style={styles.stack}>
          <Banner
            variant="stale"
            icon={BANNER_ICONS.stale}
            title="Ubicación no disponible"
            message={state.error ?? undefined}
          />
          <Button label="Reintentar" variant="secondary" onPress={onRetryPermission} />
        </View>
      );
    case 'active':
      return (
        <View style={styles.stack}>
          {/* Sin región en vivo: la hora cambia cada 5 s y el lector la anunciaría siempre. */}
          <Text style={caption}>
            {state.lastSentAt === null
              ? 'Compartiendo ubicación…'
              : `Compartiendo ubicación · último envío ${hhmmss(state.lastSentAt)}`}
          </Text>
          {state.error ? (
            <Banner
              variant="stale"
              icon={BANNER_ICONS.stale}
              title={state.error}
              message={state.pending > 0 ? pendingLabel(state.pending) : undefined}
            />
          ) : null}
        </View>
      );
  }
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.two },
});
