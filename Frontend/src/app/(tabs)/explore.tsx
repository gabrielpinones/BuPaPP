import { useRouter } from 'expo-router';
import { ChevronRight, CircleAlert } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LineCode } from '@/components/network/LineCode';
import { LineStatus } from '@/components/network/LineStatus';
import { Banner, Button, Card, ScreenHeader, TextField } from '@/components/ui';
import { MaxContentWidth, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/services/api';
import {
  getLines,
  searchNetwork,
  type LineSummary,
  type NetworkSearchResult,
  type SearchLineResult,
  type Stop,
} from '@/services/networkService';

function LineCard({ line }: { line: LineSummary | SearchLineResult }) {
  const theme = useTheme();
  const router = useRouter();
  const endpoints = 'endpoints' in line ? line.endpoints : null;
  const start = endpoints?.start ?? null;
  const end = endpoints?.end ?? null;
  const suspended = line.status === 'SUSPENDED';
  const inService = 'inServiceNow' in line && line.inServiceNow;

  return (
    <Card
      onPress={() => router.push({ pathname: '/linea/[id]', params: { id: String(line.id) } })}
      accessibilityLabel={`Línea ${line.code}, ${line.name}. Ver recorrido`}
      style={styles.card}
    >
      <LineCode code={line.code} color={line.color} />

      <View style={styles.cardBody}>
        <Text style={[Type.bodyStrong, { color: theme.text }]}>{line.name}</Text>
        {start && end ? (
          <Text style={[Type.caption, { color: theme.textSecondary }]}>
            De {start.name} a {end.name}
          </Text>
        ) : null}

        {'inServiceNow' in line || suspended ? (
          <LineStatus status={line.status} inServiceNow={inService} />
        ) : null}

        {suspended && line.statusReason ? (
          <Text style={[Type.caption, { color: theme.text }]}>{line.statusReason}</Text>
        ) : null}
      </View>
      <View aria-hidden>
        <ChevronRight size={20} color={theme.text} strokeWidth={2} />
      </View>
    </Card>
  );
}

function StopCard({ stop }: { stop: Stop }) {
  const theme = useTheme();
  const router = useRouter();

  return (
    <Card
      onPress={() => router.push({ pathname: '/paradero/[id]', params: { id: String(stop.id) } })}
      accessibilityLabel={`Paradero ${stop.name}, código ${stop.code}. Ver paradero`}
      style={styles.card}
    >
      <View style={styles.cardBody}>
        <Text style={[Type.bodyStrong, { color: theme.text }]}>{stop.name}</Text>
        <Text style={[Type.caption, { color: theme.textSecondary }]}>Código {stop.code}</Text>
      </View>
      <View aria-hidden>
        <ChevronRight size={20} color={theme.text} strokeWidth={2} />
      </View>
    </Card>
  );
}

function Message({ text, action, onAction }: { text: string; action?: string; onAction?: () => void }) {
  const theme = useTheme();
  return (
    <View style={styles.center}>
      {action ? (
        <>
          <Banner variant="error" icon={CircleAlert} title="Algo no funcionó" message={text} />
          <Button label={action} onPress={onAction ?? (() => {})} />
        </>
      ) : (
        <Text style={[Type.body, styles.messageText, { color: theme.text }]}>{text}</Text>
      )}
    </View>
  );
}

export default function LinesScreen() {
  const theme = useTheme();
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
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
      <ScreenHeader title="Líneas" safeTop={false} />
      <View style={styles.search}>
        <TextField
          label="Buscar línea o paradero"
          value={query}
          onChangeText={setQuery}
          placeholder="Código o nombre"
          autoCorrect={false}
        />
      </View>

      {isSearching ? (
        searchPending ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.primary} />
          </View>
        ) : searchState.error ? (
          <Message text={searchState.error} action="Reintentar" onAction={retrySearch} />
        ) : searchedLines.length === 0 && searchedStops.length === 0 ? (
          <Message text="Ninguna línea ni paradero coincide con la búsqueda. Prueba con otro código o nombre." />
        ) : (
          <ScrollView contentContainerStyle={styles.list}>
            {searchedLines.map((line) => (
              <LineCard key={line.id} line={line} />
            ))}
            {searchedStops.length > 0 ? (
              <View style={styles.stopsSection}>
                <Text role="heading" aria-level={2} style={[Type.heading, { color: theme.text }]}>
                  Paraderos
                </Text>
                {searchedStops.map((stop) => (
                  <StopCard key={stop.id} stop={stop} />
                ))}
              </View>
            ) : null}
          </ScrollView>
        )
      ) : loading ? (
        <View role="progressbar" accessibilityLabel="Cargando las líneas" style={styles.center}>
          <ActivityIndicator size="large" color={theme.primary} />
        </View>
      ) : error ? (
        <Message text={error} action="Reintentar" onAction={retry} />
      ) : (
        <FlatList
          data={lines}
          keyExtractor={(line) => String(line.id)}
          renderItem={({ item }) => <LineCard line={item} />}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Message text="No hay líneas disponibles por ahora. Vuelve a intentar en unos minutos." />}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  search: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.three },
  list: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.five,
  },
  center: { alignItems: 'center', justifyContent: 'center', padding: Spacing.four, gap: Spacing.three },
  messageText: { textAlign: 'center' },
  // flexWrap: en pantallas angostas (web con barra lateral) el texto pasa bajo el código en vez de apretarse.
  card: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.three },
  cardBody: { flex: 1, flexBasis: 140, gap: Spacing.one },
  stopsSection: { gap: Spacing.three, marginTop: Spacing.two },
});
