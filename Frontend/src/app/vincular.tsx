import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { Bus } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ACCOUNT_MAX_WIDTH } from '@/components/account/AccountScreen';
import { safeNext } from '@/components/auth/safeNext';
import { describeGuestStartError, type ErrorNotice } from '@/components/passenger/errors';
import { BANNER_ICONS, Banner, Button } from '@/components/ui';
import { Border, Radius, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { extractLinkCode } from '@/services/linksService';
import { useSession } from '@/services/session';

/**
 * Entrada del enlace profundo del QR del bus:
 * voybus://vincular?codigo=VB-001 (o /vincular?codigo=VB-001 en web).
 */
export default function VincularDeepLinkScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ codigo?: string | string[] }>();
  const { status, continueAsGuest } = useSession();

  const rawCodigo = Array.isArray(params.codigo) ? params.codigo[0] : params.codigo;
  const code = typeof rawCodigo === 'string' ? extractLinkCode(rawCodigo) : null;

  const [loading, setLoading] = useState(false);
  const [guestError, setGuestError] = useState<ErrorNotice | null>(null);
  const busyRef = useRef(false);

  if (status === 'restoring') {
    return (
      <View style={[styles.centerScreen, { backgroundColor: theme.background }]}>
        <ActivityIndicator
          size="large"
          color={theme.primary}
          accessibilityLabel="Comprobando tu sesión"
        />
        <Text style={[Type.body, { color: theme.text }]}>Abriendo VoyBus…</Text>
      </View>
    );
  }

  if (code && (status === 'guest' || status === 'user')) {
    return <Redirect href={{ pathname: '/viaje/vincular', params: { codigo: code } }} />;
  }

  const handleContinueAsGuest = async (targetCode: string | null) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setLoading(true);
    setGuestError(null);
    try {
      await continueAsGuest();
      if (targetCode) {
        router.replace({ pathname: '/viaje/vincular', params: { codigo: targetCode } });
      } else {
        router.replace('/viaje/vincular');
      }
    } catch (error) {
      setGuestError(describeGuestStartError(error));
    } finally {
      busyRef.current = false;
      setLoading(false);
    }
  };

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: theme.background }]}
      contentContainerStyle={[
        styles.scrollContent,
        {
          paddingTop: insets.top + Spacing.five,
          paddingBottom: insets.bottom + Spacing.five,
        },
      ]}
    >
      <View style={styles.column}>
        {status === 'driver' || status === 'admin' ? (
          <>
            <Banner
              variant="stale"
              icon={BANNER_ICONS.stale}
              title="Esta función es para pasajeros."
              message="Tu sesión actual es de operación y no permite vincularse a un bus."
            />
            <Button label="Ir al inicio" onPress={() => router.replace('/')} />
          </>
        ) : !code ? (
          <>
            <Banner
              variant="error"
              icon={BANNER_ICONS.error}
              title="No pudimos leer el código del bus."
              message="Escribe el código impreso bajo el QR en la pestaña Viaje."
            />
            {guestError ? (
              <Banner
                variant="error"
                icon={BANNER_ICONS.error}
                title={guestError.title}
                message={guestError.message}
              />
            ) : null}
            {status === 'guest' || status === 'user' ? (
              <Button
                label="Escribir código del bus"
                onPress={() => router.replace('/viaje/vincular')}
              />
            ) : (
              <View style={styles.actions}>
                <Button
                  label="Continuar sin cuenta"
                  loading={loading}
                  loadingLabel="Entrando…"
                  onPress={() => void handleContinueAsGuest(null)}
                />
                <Button
                  variant="secondary"
                  label="Iniciar sesión"
                  disabled={loading}
                  onPress={() =>
                    router.push({
                      pathname: '/login',
                      params: { next: safeNext('/viaje/vincular') },
                    })
                  }
                />
              </View>
            )}
          </>
        ) : (
          <>
            <View
              aria-hidden
              style={[
                styles.iconBadge,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Bus size={28} color={theme.text} strokeWidth={2} aria-hidden />
            </View>

            <View style={styles.headerBlock}>
              <Text role="heading" aria-level={1} style={[Type.display, { color: theme.text }]}>
                {`Subir al bus ${code}`}
              </Text>
              <Text style={[Type.body, { color: theme.textSecondary }]}>
                Entra sin cuenta o inicia sesión para confirmar el bus y pedir tu parada.
              </Text>
            </View>

            {guestError ? (
              <Banner
                variant="error"
                icon={BANNER_ICONS.error}
                title={guestError.title}
                message={guestError.message}
              />
            ) : null}

            <View style={styles.actions}>
              <Button
                label="Continuar sin cuenta"
                loading={loading}
                loadingLabel="Entrando…"
                onPress={() => void handleContinueAsGuest(code)}
              />
              <Button
                variant="secondary"
                label="Iniciar sesión"
                disabled={loading}
                onPress={() =>
                  router.push({
                    pathname: '/login',
                    params: {
                      next: safeNext(`/vincular?codigo=${encodeURIComponent(code)}`),
                    },
                  })
                }
              />
            </View>
          </>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  centerScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
    gap: Spacing.three,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.three,
  },
  column: {
    width: '100%',
    maxWidth: ACCOUNT_MAX_WIDTH,
    alignSelf: 'center',
    gap: Spacing.four,
  },
  iconBadge: {
    width: 56,
    height: 56,
    borderRadius: Radius.pill,
    borderWidth: Border.thin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBlock: {
    gap: Spacing.two,
  },
  actions: {
    gap: Spacing.two,
  },
});
