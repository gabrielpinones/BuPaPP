import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiError } from '@/services/api';
import { getLines, type LineSummary } from '@/services/networkService';

const normalize = (value: string) =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// Texto oscuro sobre colores de línea claros (p. ej. amarillo), blanco sobre los oscuros.
const textOn = (hex: string) => {
  const n = parseInt(hex.replace('#', ''), 16);
  if (Number.isNaN(n)) return '#FFFFFF';
  const luminance = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return luminance > 0.6 ? '#26343B' : '#FFFFFF';
};

function LineCard({ line }: { line: LineSummary }) {
  const { start, end } = line.endpoints;
  const suspended = line.status === 'SUSPENDED';

  return (
    <View style={styles.card}>
      <View style={[styles.codePill, { backgroundColor: line.color }]}>
        <Text style={[styles.codeText, { color: textOn(line.color) }]}>{line.code}</Text>
      </View>

      <View style={styles.cardBody}>
        <Text style={styles.lineName}>{line.name}</Text>
        {start && end ? (
          <Text style={styles.route}>
            {start.name} → {end.name}
          </Text>
        ) : null}

        <View style={styles.badges}>
          <View style={[styles.badge, line.inServiceNow ? styles.badgeOn : styles.badgeOff]}>
            <Text style={styles.badgeText}>
              {line.inServiceNow ? 'En horario' : 'Fuera de horario'}
            </Text>
          </View>
          {suspended ? (
            <View style={[styles.badge, styles.badgeSuspended]}>
              <Text style={[styles.badgeText, styles.badgeSuspendedText]}>Suspendida</Text>
            </View>
          ) : null}
        </View>

        {suspended && line.statusReason ? (
          <Text style={styles.reason}>{line.statusReason}</Text>
        ) : null}
      </View>
    </View>
  );
}

function Message({ text, action, onAction }: { text: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.center}>
      <Text style={styles.messageText}>{text}</Text>
      {action ? (
        <Pressable style={styles.retryButton} onPress={onAction} accessibilityRole="button">
          <Text style={styles.retryText}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export default function LinesScreen() {
  const [lines, setLines] = useState<LineSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getLines()
      .then((data) => {
        if (!active) return;
        setLines(data);
        setError(null);
      })
      .catch((e) => {
        if (active) setError(e instanceof ApiError ? e.message : 'No se pudieron cargar las líneas.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  const retry = () => {
    setLoading(true);
    setAttempt((n) => n + 1);
  };

  const filtered = useMemo(() => {
    const term = normalize(query);
    if (!term) return lines;
    return lines.filter(
      (line) => normalize(line.code).includes(term) || normalize(line.name).includes(term),
    );
  }, [lines, query]);

  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.title}>Líneas</Text>
      <TextInput
        style={styles.search}
        value={query}
        onChangeText={setQuery}
        placeholder="Buscar por código o nombre"
        placeholderTextColor="#718087"
        autoCorrect={false}
        accessibilityLabel="Buscar línea"
      />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#26343B" />
        </View>
      ) : error ? (
        <Message text={error} action="Reintentar" onAction={retry} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(line) => String(line.id)}
          renderItem={({ item }) => <LineCard line={item} />}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <Message text={query ? 'Ninguna línea coincide con la búsqueda.' : 'No hay líneas disponibles.'} />
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F5F7F8', paddingHorizontal: 16 },
  title: { color: '#26343B', fontSize: 21, fontWeight: 'bold', marginTop: 16 },
  search: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#C6D8DE',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginVertical: 12,
    color: '#26343B',
    fontSize: 14,
  },
  list: { gap: 10, paddingBottom: 20 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  messageText: { color: '#52636A', fontSize: 14, textAlign: 'center' },
  retryButton: {
    backgroundColor: '#26343B',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryText: { color: '#F5F7F8', fontWeight: '600' },
  card: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE9EC',
    borderRadius: 16,
    padding: 14,
  },
  codePill: {
    minWidth: 52,
    height: 36,
    paddingHorizontal: 10,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeText: { fontWeight: 'bold', fontSize: 14 },
  cardBody: { flex: 1, gap: 4 },
  lineName: { color: '#26343B', fontSize: 15, fontWeight: '600' },
  route: { color: '#52636A', fontSize: 12 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  badgeOn: { backgroundColor: '#D5EBDD' },
  badgeOff: { backgroundColor: '#DCE9EC' },
  badgeSuspended: { backgroundColor: '#F8D7D5' },
  badgeText: { color: '#26343B', fontSize: 11, fontWeight: '600' },
  badgeSuspendedText: { color: '#8A1F1A' },
  reason: { color: '#8A1F1A', fontSize: 12, marginTop: 2 },
});
