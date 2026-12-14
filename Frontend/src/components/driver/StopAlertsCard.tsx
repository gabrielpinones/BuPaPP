import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Banner, BANNER_ICONS } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { SectionCard } from './SectionCard';
import { useStopAlertSound } from './use-stop-alert-sound';
import { useTripStopAlerts } from './use-trip-stop-alerts';

const requestsLabel = (n: number) => `${n} ${n === 1 ? 'solicitud' : 'solicitudes'}`;

export function StopAlertsCard({ tripId }: { tripId: number | null }) {
  const theme = useTheme();
  const { stops, subscribed } = useTripStopAlerts(tripId);
  useStopAlertSound(stops);
  const [knownCodes, setKnownCodes] = useState<string[]>([]);
  const [announcement, setAnnouncement] = useState('');

  // Se compara durante el render para no llamar setState dentro de un efecto.
  const codes = stops.map((s) => s.code);
  if (codes.join('|') !== knownCodes.join('|')) {
    const fresh = stops.filter((s) => !knownCodes.includes(s.code));
    setKnownCodes(codes);
    // Se vacía al quitar paraderos para que una solicitud repetida en el mismo vuelva a anunciarse.
    setAnnouncement(fresh.length > 0 ? `Nueva solicitud en ${fresh[fresh.length - 1].name}` : '');
  }

  const next = stops.filter((s) => s.next);
  const others = stops.filter((s) => !s.next);

  return (
    <SectionCard title="Alertas de parada">
      {tripId === null ? (
        <Text style={[Type.body, { color: theme.text }]}>
          Las alertas aparecen cuando hay un viaje en curso.
        </Text>
      ) : (
        <View style={styles.body}>
          {subscribed === false ? (
            <Banner
              variant="stale"
              icon={BANNER_ICONS.stale}
              title="No se pudo conectar a las alertas en tiempo real."
            />
          ) : null}
          <View accessibilityLiveRegion="polite" style={styles.body}>
            {announcement ? (
              <Text style={styles.hidden}>
                {announcement}
              </Text>
            ) : null}
            {stops.length === 0 ? (
              <Text style={[Type.body, { color: theme.text }]}>
                Sin solicitudes de parada por ahora.
              </Text>
            ) : null}
            {next.map((s) => (
              <Banner
                key={s.code}
                variant="next"
                icon={BANNER_ICONS.next}
                title={`Próximo paradero: ${s.name}`}
                message={`${s.code} · ${requestsLabel(s.requests)}`}
              />
            ))}
            {others.map((s) => (
              <View key={s.code} style={styles.row}>
                <Text style={[Type.bodyStrong, { color: theme.text }]}>{s.name}</Text>
                <Text style={[Type.caption, { color: theme.textSecondary }]}>
                  {`${s.code} · ${requestsLabel(s.requests)}`}
                </Text>
              </View>
            ))}
          </View>
        </View>
      )}
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  body: { gap: Spacing.two },
  row: { gap: Spacing.half },
  hidden: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
});
