import { useRouter } from 'expo-router';
import { ChevronRight, CircleAlert, Star, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { LineCode } from '@/components/network/LineCode';
import { messageFor } from '@/components/network/errors';
import { Banner, BANNER_ICONS, Button, Card, ScreenHeader } from '@/components/ui';
import { Border, MaxContentWidth, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';
import {
  addFavoriteLine,
  addFavoriteStop,
  getFavorites,
  removeFavoriteLine,
  removeFavoriteStop,
  type FavoriteLine,
  type FavoriteStop,
} from '@/services/meService';

type Removed = { kind: 'line'; item: FavoriteLine } | { kind: 'stop'; item: FavoriteStop };

const UNDO_MS = 5000;

function RemoveButton({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  const { handlers, ringStyle } = useKeyboardFocusRing();
  return (
    <Pressable
      role="button"
      accessibilityLabel={label}
      onPress={onPress}
      {...handlers}
      style={({ pressed }) => [
        styles.remove,
        { backgroundColor: theme.surface, borderColor: theme.border },
        pressed && styles.pressed,
        ringStyle,
      ]}
    >
      <X size={20} color={theme.text} strokeWidth={2} aria-hidden />
      <Text style={[Type.label, { color: theme.text }]}>Quitar</Text>
    </Pressable>
  );
}

export default function FavoritesScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const [lines, setLines] = useState<FavoriteLine[]>([]);
  const [stops, setStops] = useState<FavoriteStop[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [removed, setRemoved] = useState<Removed | null>(null);
  const [attempt, setAttempt] = useState(0);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    getFavorites()
      .then((data) => {
        if (!active) return;
        setLines(data.lines);
        setStops(data.stops);
        setLoadError(null);
      })
      .catch((e) => {
        if (active) setLoadError(messageFor(e, 'favoritos'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  useEffect(
    () => () => {
      if (undoTimer.current) clearTimeout(undoTimer.current);
    },
    [],
  );

  const announce = useCallback((value: Removed) => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setRemoved(value);
    undoTimer.current = setTimeout(() => setRemoved(null), UNDO_MS);
  }, []);

  const removeLine = async (item: FavoriteLine) => {
    setActionError(null);
    setLines((prev) => prev.filter((line) => line.id !== item.id));
    try {
      await removeFavoriteLine(item.id);
      announce({ kind: 'line', item });
    } catch (e) {
      setLines((prev) => (prev.some((line) => line.id === item.id) ? prev : [...prev, item]));
      setActionError(messageFor(e, 'favorito'));
    }
  };

  const removeStop = async (item: FavoriteStop) => {
    setActionError(null);
    setStops((prev) => prev.filter((stop) => stop.id !== item.id));
    try {
      await removeFavoriteStop(item.id);
      announce({ kind: 'stop', item });
    } catch (e) {
      setStops((prev) => (prev.some((stop) => stop.id === item.id) ? prev : [...prev, item]));
      setActionError(messageFor(e, 'favorito'));
    }
  };

  const undo = async () => {
    if (!removed) return;
    const current = removed;
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setRemoved(null);
    setActionError(null);
    try {
      if (current.kind === 'line') {
        await addFavoriteLine(current.item.id);
        setLines((prev) => [...prev, current.item].sort((a, b) => a.code.localeCompare(b.code)));
      } else {
        await addFavoriteStop(current.item.id);
        setStops((prev) => [...prev, current.item].sort((a, b) => a.code.localeCompare(b.code)));
      }
    } catch (e) {
      setActionError(messageFor(e, 'favorito'));
    }
  };

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const isEmpty = lines.length === 0 && stops.length === 0;
  const removedText = removed
    ? removed.kind === 'line'
      ? `Quitaste la línea ${removed.item.code}.`
      : `Quitaste el paradero ${removed.item.code}.`
    : null;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['left', 'right', 'bottom']}>
      <ScreenHeader title="Favoritos" onBack={goBack} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Spacing.five + insets.bottom }]}>
        {loading ? (
          <View role="progressbar" accessibilityLabel="Cargando tus favoritos" style={styles.center}>
            <ActivityIndicator size="large" color={theme.primary} />
            <Text style={[Type.body, { color: theme.text }]}>Cargando tus favoritos…</Text>
          </View>
        ) : loadError ? (
          <View style={styles.block}>
            <Banner variant="error" icon={CircleAlert} title="No se pudieron cargar" message={loadError} />
            <Button
              label="Reintentar"
              onPress={() => {
                setLoading(true);
                setAttempt((n) => n + 1);
              }}
            />
          </View>
        ) : (
          <>
            {actionError ? (
              <Banner variant="error" icon={BANNER_ICONS.error} title="No se guardó el cambio" message={actionError} />
            ) : null}

            {removedText ? (
              <View
                role="status"
                accessibilityLiveRegion="polite"
                style={[styles.undo, { backgroundColor: theme.surface, borderColor: theme.border }]}
              >
                <Text style={[Type.body, styles.undoText, { color: theme.text }]}>{removedText}</Text>
                <Button label="Deshacer" variant="text" fullWidth={false} onPress={() => void undo()} />
              </View>
            ) : null}

            {isEmpty ? (
              <View style={styles.empty}>
                <Star size={40} color={theme.text} strokeWidth={2} aria-hidden />
                <Text role="heading" aria-level={2} style={[Type.title, styles.centerText, { color: theme.text }]}>
                  Aún no tienes favoritos
                </Text>
                <Text style={[Type.body, styles.centerText, { color: theme.text }]}>
                  Guarda las líneas y los paraderos que usas para encontrarlos rápido.
                </Text>
                <Button label="Ver las líneas" onPress={() => router.replace('/explore')} />
              </View>
            ) : (
              <>
                <Text role="heading" aria-level={2} style={[Type.heading, { color: theme.text }]}>
                  Líneas
                </Text>
                {lines.length === 0 ? (
                  <Text style={[Type.body, { color: theme.textSecondary }]}>No tienes líneas guardadas.</Text>
                ) : (
                  lines.map((line) => (
                    <View key={line.id} style={styles.item}>
                      <Card
                        onPress={() => router.push({ pathname: '/linea/[id]', params: { id: String(line.id) } })}
                        accessibilityLabel={`Línea ${line.code}, ${line.name}. Ver recorrido`}
                        style={styles.row}
                      >
                        <LineCode code={line.code} color={line.color} />
                        <Text style={[Type.bodyStrong, styles.rowText, { color: theme.text }]}>{line.name}</Text>
                        <View aria-hidden>
                          <ChevronRight size={20} color={theme.text} strokeWidth={2} />
                        </View>
                      </Card>
                      <RemoveButton
                        label={`Quitar la línea ${line.code} de favoritos`}
                        onPress={() => void removeLine(line)}
                      />
                    </View>
                  ))
                )}

                <Text role="heading" aria-level={2} style={[Type.heading, { color: theme.text }]}>
                  Paraderos
                </Text>
                {stops.length === 0 ? (
                  <Text style={[Type.body, { color: theme.textSecondary }]}>No tienes paraderos guardados.</Text>
                ) : (
                  stops.map((stop) => (
                    <View key={stop.id} style={styles.item}>
                      <Card
                        onPress={() => router.push({ pathname: '/paradero/[id]', params: { id: String(stop.id) } })}
                        accessibilityLabel={`Paradero ${stop.name}, código ${stop.code}. Ver paradero`}
                        style={styles.row}
                      >
                        <View style={styles.rowText}>
                          <Text style={[Type.bodyStrong, { color: theme.text }]}>{stop.name}</Text>
                          <Text style={[Type.caption, { color: theme.textSecondary }]}>Código {stop.code}</Text>
                        </View>
                        <View aria-hidden>
                          <ChevronRight size={20} color={theme.text} strokeWidth={2} />
                        </View>
                      </Card>
                      <RemoveButton
                        label={`Quitar el paradero ${stop.name} de favoritos`}
                        onPress={() => void removeStop(stop)}
                      />
                    </View>
                  ))
                )}
              </>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    padding: Spacing.three,
    gap: Spacing.three,
  },
  center: { alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.five },
  block: { gap: Spacing.three },
  empty: { alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.five },
  centerText: { textAlign: 'center' },
  item: { gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  rowText: { flex: 1, gap: Spacing.half },
  remove: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: Spacing.one,
    minHeight: Touch.min,
    paddingHorizontal: Spacing.three,
    borderWidth: Border.thin,
    borderRadius: Radius.pill,
  },
  pressed: { transform: [{ scale: 0.98 }] },
  undo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingLeft: Spacing.three,
    borderWidth: Border.thin,
    borderRadius: Radius.md,
  },
  undoText: { flex: 1 },
});
