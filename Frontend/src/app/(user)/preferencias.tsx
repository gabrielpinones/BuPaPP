import { CircleAlert, Lock } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import {
  AccountScreen,
  NOTICE_TYPES,
  SectionTitle,
  Switch,
  ThemeChoice,
  UNKNOWN_NOTICE,
} from '@/components/account';
import { Banner, Button } from '@/components/ui';
import { Border, Spacing, Touch, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  buildNotificationsMap,
  getPreferences,
  updatePreferences,
  type ThemePreference,
  type UserPreferences,
} from '@/services/meService';
import { applyThemePreference, saveAccountThemePreference } from '@/services/themePreference';

export default function PreferencesScreen() {
  const theme = useTheme();
  const [prefs, setPrefs] = useState<UserPreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  // Candado síncrono: dos toques seguidos llegan antes de que `saving` se actualice.
  const locked = useRef(false);
  const [error, setError] = useState<string>();

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getPreferences()
      .then((loaded) => {
        if (!active) return;
        setPrefs(loaded);
        setLoadFailed(false);
        // Si se entró directo a esta pantalla, el tema guardado aún no estaba aplicado.
        applyThemePreference(loaded.theme);
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  function retry() {
    setLoading(true);
    setAttempt((value) => value + 1);
  }

  async function handleTheme(next: ThemePreference) {
    if (!prefs || locked.current) return;
    locked.current = true;
    const previous = prefs;
    setError(undefined);
    setSaving(true);
    setPrefs({ ...prefs, theme: next });
    try {
      setPrefs(await saveAccountThemePreference(next, previous.theme));
    } catch {
      setPrefs(previous);
      setError('No se pudo guardar el tema. Se mantuvo el anterior.');
    } finally {
      locked.current = false;
      setSaving(false);
    }
  }

  async function handleNotice(type: string, enabled: boolean) {
    if (!prefs || locked.current) return;
    locked.current = true;
    const previous = prefs;
    // El PUT reemplaza el mapa completo y rechaza los tipos que no se pueden configurar.
    const merged = buildNotificationsMap(prefs, type, enabled);
    const map = Object.fromEntries(
      Object.entries(merged).filter(([key]) => prefs.configurableTypes.includes(key)),
    );
    setError(undefined);
    setSaving(true);
    setPrefs({ ...prefs, notificationsByType: map });
    try {
      setPrefs(await updatePreferences({ theme: prefs.theme, notificationsByType: map }));
    } catch {
      setPrefs(previous);
      setError('No se pudo guardar el cambio. Se mantuvo el estado anterior.');
    } finally {
      locked.current = false;
      setSaving(false);
    }
  }

  // Los tipos fijos que ve un pasajero: los del servidor que tienen texto propio.
  const lockedTypes = prefs?.lockedTypes.filter((type) => type in NOTICE_TYPES) ?? [];

  return (
    <AccountScreen title="Preferencias">
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.primary} accessibilityLabel="Cargando tus preferencias" />
          <Text style={[Type.body, { color: theme.text }]}>Cargando tus preferencias…</Text>
        </View>
      ) : loadFailed || !prefs ? (
        <View style={styles.block}>
          <Banner
            variant="error"
            icon={CircleAlert}
            title="No pudimos cargar tus preferencias."
            message="Revisa tu conexión e inténtalo otra vez."
          />
          <Button label="Reintentar" onPress={retry} />
        </View>
      ) : (
        <>
          {error ? <Banner variant="error" icon={CircleAlert} title={error} /> : null}

          <View style={styles.block}>
            <SectionTitle>Apariencia</SectionTitle>
            <ThemeChoice value={prefs.theme} onChange={handleTheme} disabled={saving} />
          </View>

          <View>
            <SectionTitle>Avisos</SectionTitle>
            <Text style={[Type.body, styles.intro, { color: theme.text }]}>
              Elige qué avisos llegan como notificación al teléfono. Todos siguen apareciendo dentro de
              la app.
            </Text>
            {prefs.configurableTypes.length === 0 ? (
              <Text style={[Type.body, { color: theme.text }]}>No tienes avisos que configurar.</Text>
            ) : (
              prefs.configurableTypes.map((type) => {
                const notice = NOTICE_TYPES[type] ?? UNKNOWN_NOTICE;
                return (
                  <Switch
                    key={type}
                    title={notice.title}
                    description={notice.description}
                    value={prefs.notificationsByType[type] !== false}
                    onValueChange={(value) => handleNotice(type, value)}
                    disabled={saving}
                  />
                );
              })
            )}
          </View>

          {lockedTypes.length > 0 ? (
            <View>
              <SectionTitle>Avisos que no se pueden desactivar</SectionTitle>
              {lockedTypes.map((type) => (
                <View key={type} style={[styles.locked, { borderBottomColor: theme.border }]}>
                  <Lock size={24} color={theme.text} strokeWidth={2} aria-hidden />
                  <View style={styles.lockedTexts}>
                    <Text style={[Type.bodyStrong, { color: theme.text }]}>{NOTICE_TYPES[type].title}</Text>
                    <Text style={[Type.body, { color: theme.textSecondary }]}>
                      {NOTICE_TYPES[type].description}
                    </Text>
                    <Text style={[Type.label, { color: theme.text }]}>
                      Siempre activo: es la función principal de VoyBus.
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          ) : null}
        </>
      )}
    </AccountScreen>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.five },
  block: { gap: Spacing.three },
  intro: { marginBottom: Spacing.two },
  locked: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.three,
    minHeight: Touch.min + Spacing.three,
    paddingVertical: Spacing.two + Spacing.one,
    borderBottomWidth: Border.thin,
  },
  lockedTexts: { flex: 1, gap: Spacing.half },
});
