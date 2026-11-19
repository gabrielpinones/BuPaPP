import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiError } from '@/services/api';
import {
  getLines,
  searchNetwork,
  type LineSummary,
  type NetworkSearchResult,
  type SearchLineResult,
  type Stop,
} from '@/services/networkService';

// Texto oscuro sobre colores de línea claros (p. ej. amarillo), blanco sobre los oscuros.
const textOn = (hex: string) => {
  const n = parseInt(hex.replace('#', ''), 16);
  if (Number.isNaN(n)) return '#FFFFFF';
  const luminance = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return luminance > 0.6 ? '#26343B' : '#FFFFFF';
};

function LineCard({ line }: { line: LineSummary | SearchLineResult }) {
  const endpoints = 'endpoints' in line ? line.endpoints : null;
  const start = endpoints?.start ?? null;
  const end = endpoints?.end ?? null;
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

        {'inServiceNow' in line || suspended ? (
          <View style={styles.badges}>
            {'inServiceNow' in line ? (
              <View style={[styles.badge, line.inServiceNow ? styles.badgeOn : styles.badgeOff]}>
                <Text style={styles.badgeText}>
                  {line.inServiceNow ? 'En horario' : 'Fuera de horario'}
                </Text>
              </View>
            ) : null}
            {suspended ? (
              <View style={[styles.badge, styles.badgeSuspended]}>
                <Text style={[styles.badgeText, styles.badgeSuspendedText]}>Suspendida</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {suspended && line.statusReason ? (
          <Text style={styles.reason}>{line.statusReason}</Text>
        ) : null}
      </View>
    </View>
  );
}

function StopCard({ stop }: { stop: Stop }) {
  return (
    <View style={styles.card}>
      <View style={styles.stopPill}>
        <Text style={styles.stopCode}>{stop.code}</Text>
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.lineName}>{stop.name}</Text>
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
  const [searchAttempt, setSearchAttempt] = useState(0);
  const [searchState, setSearchState] = useState<{
    query: string;
    loading: boolean;
    error: string | null;
    result: NetworkSearchResult | null;
  }>({
    query: '',
    loading: false,
    error: null,
    result: null,
  });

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

  const trimmedQuery = query.trim();
  const isSearching = trimmedQuery.length >= 2;

  // Búsqueda remota con espera de 300 ms tras la última tecla; descarta respuestas viejas.
  useEffect(() => {
    if (trimmedQuery.length < 2) return;

    let active = true;
    const timer = setTimeout(() => {
      setSearchState((prev) => ({
        query: trimmedQuery,
        loading: true,
        error: null,
        result: prev.query === trimmedQuery ? prev.result : null,
      }));

      searchNetwork(trimmedQuery)
        .then((data) => {
          if (!active) return;
          setSearchState({
            query: trimmedQuery,
            loading: false,
            error: null,
            result: data,
          });
        })
        .catch((e) => {
          if (!active) return;
          setSearchState({
            query: trimmedQuery,
            loading: false,
            error: e instanceof ApiError ? e.message : 'No se pudo realizar la búsqueda.',
            result: null,
          });
        });
    }, 300);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [trimmedQuery, searchAttempt]);

  const retry = () => {
    setLoading(true);
    setAttempt((n) => n + 1);
  };

  const retrySearch = () => {
    setSearchState((prev) => ({ ...prev, loading: true, error: null }));
    setSearchAttempt((n) => n + 1);
  };

  const linesById = useMemo(() => new Map(lines.map((line) => [line.id, line])), [lines]);

  const searchedLines = useMemo(
    () => (searchState.result?.lines ?? []).map((line) => linesById.get(line.id) ?? line),
    [searchState.result, linesById],
  );
  const searchedStops = searchState.result?.stops ?? [];
  const searchPending = isSearching && (searchState.loading || searchState.query !== trimmedQuery);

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
        accessibilityLabel="Buscar línea o paradero"
      />

      {isSearching ? (
        searchPending ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color="#26343B" />
          </View>
        ) : searchState.error ? (
          <Message text={searchState.error} action="Reintentar" onAction={retrySearch} />
        ) : searchedLines.length === 0 && searchedStops.length === 0 ? (
          <Message text="Ninguna línea ni paradero coincide con la búsqueda." />
        ) : (
          <ScrollView contentContainerStyle={styles.list}>
            {searchedLines.map((line) => (
              <LineCard key={line.id} line={line} />
            ))}
            {searchedStops.length > 0 ? (
              <View style={styles.stopsSection}>
                <Text style={styles.sectionTitle}>Paraderos</Text>
                {searchedStops.map((stop) => (
                  <StopCard key={stop.id} stop={stop} />
                ))}
              </View>
            ) : null}
          </ScrollView>
        )
      ) : loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#26343B" />
        </View>
      ) : error ? (
        <Message text={error} action="Reintentar" onAction={retry} />
      ) : (
        <FlatList
          data={lines}
          keyExtractor={(line) => String(line.id)}
          renderItem={({ item }) => <LineCard line={item} />}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Message text="No hay líneas disponibles." />}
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
  stopsSection: { gap: 10, marginTop: 6 },
  sectionTitle: { color: '#26343B', fontSize: 15, fontWeight: 'bold' },
  stopPill: {
    minWidth: 52,
    height: 36,
    paddingHorizontal: 10,
    borderRadius: 18,
    backgroundColor: '#DCE9EC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopCode: { color: '#26343B', fontWeight: 'bold', fontSize: 13 },
});
