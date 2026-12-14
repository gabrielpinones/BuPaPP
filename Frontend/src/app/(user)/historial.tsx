import { useRouter } from 'expo-router';
import { History } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  DATE_RANGE_OPTIONS,
  FilterChip,
  FilterDialog,
  groupHistoryByDay,
  HistoryRow,
  useHistoryFeed,
  type DateRangePreset,
  type FilterOption,
} from '@/components/notices';
import { Button, EmptyState, ListFooter, ScreenHeader, ScreenState } from '@/components/ui';
import { MaxContentWidth, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { LineSummary } from '@/services/networkService';

const ALL_LINES_VALUE = 'all' as const;
const ALL_LINES_LABEL = 'Todas las líneas';

function dateRangeLabel(preset: DateRangePreset): string {
  return DATE_RANGE_OPTIONS.find((item) => item.value === preset)?.label ?? 'Últimos 30 días';
}

function lineFilterLabel(lines: LineSummary[], lineId: number | null): string {
  const line = lines.find((entry) => entry.id === lineId);
  return line ? `Línea ${line.code}` : ALL_LINES_LABEL;
}

function lineFilterOptions(lines: LineSummary[]): FilterOption<string>[] {
  return [
    { value: ALL_LINES_VALUE, label: ALL_LINES_LABEL },
    ...lines.map((line) => ({
      value: String(line.id),
      label: `Línea ${line.code}: ${line.name}`,
      lineBadge: { code: line.code, color: line.color },
    })),
  ];
}

function parseLineFilterValue(value: string): number | null {
  if (value === ALL_LINES_VALUE) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export default function HistorialScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const [datePreset, setDatePreset] = useState<DateRangePreset>('30d');
  const [selectedLineId, setSelectedLineId] = useState<number | null>(null);
  const [dateDialogOpen, setDateDialogOpen] = useState(false);
  const [lineDialogOpen, setLineDialogOpen] = useState(false);

  const feed = useHistoryFeed(datePreset, selectedLineId);

  const dateChipRef = useRef<ComponentRef<typeof Pressable> | null>(null);
  const lineChipRef = useRef<ComponentRef<typeof Pressable> | null>(null);

  const handleOpenLine = useCallback(
    (lineId: number) => {
      router.push({ pathname: '/linea/[id]', params: { id: String(lineId) } });
    },
    [router],
  );

  const handleClearFilters = useCallback(() => {
    setDatePreset('all');
    setSelectedLineId(null);
  }, []);

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/profile');
  };

  const sections = useMemo(() => groupHistoryByDay(feed.items), [feed.items]);
  const lineDialogOptions = useMemo(() => lineFilterOptions(feed.lines), [feed.lines]);

  const dateLabel = dateRangeLabel(datePreset);
  const lineChipLabel = lineFilterLabel(feed.lines, selectedLineId);
  const hasActiveFilters = datePreset !== 'all' || selectedLineId !== null;

  const emptyBlock = hasActiveFilters ? (
    <EmptyState
      icon={History}
      title="No hay viajes con estos filtros"
      message="Prueba con otro rango de fechas o con todas las líneas."
      action={{ label: 'Quitar filtros', variant: 'secondary', onPress: handleClearFilters }}
    />
  ) : (
    <EmptyState
      icon={History}
      title="Aún no tienes viajes"
      message="Cuando subas a un bus con tu cuenta, tus viajes aparecerán aquí."
      action={{ label: 'Subir al bus', onPress: () => router.push('/viaje') }}
    />
  );

  const listFooter = (
    <ListFooter
      loading={feed.loadingMore}
      loadingLabel="Cargando más viajes"
      error={feed.moreError}
      onRetry={() => void feed.loadNextPage()}
    />
  );

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: theme.background }]}
      edges={['left', 'right', 'bottom']}
    >
      <View style={styles.columnHeader}>
        <ScreenHeader title="Historial de viajes" onBack={handleBack} />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filtersRow}
        >
          <FilterChip
            chipRef={dateChipRef}
            label={dateLabel}
            accessibilityLabel={`Filtrar por fechas: ${dateLabel}`}
            active={datePreset !== 'all'}
            leadingCalendar
            onPress={() => setDateDialogOpen(true)}
          />
          <FilterChip
            chipRef={lineChipRef}
            label={lineChipLabel}
            accessibilityLabel={`Filtrar por línea: ${lineChipLabel}`}
            active={selectedLineId !== null}
            onPress={() => setLineDialogOpen(true)}
          />
        </ScrollView>
      </View>

      {feed.loading ? (
        <ScreenState
          status="loading"
          label="Cargando tu historial…"
          accessibilityLabel="Cargando tu historial de viajes"
        />
      ) : feed.loadError ? (
        <ScreenState status="error" title={feed.loadError.title} message={feed.loadError.message}>
          {feed.loadError.kind === 'forbidden' ? (
            <Button label="Iniciar sesión" onPress={() => router.push('/login')} />
          ) : feed.loadError.kind === 'validation' ? (
            <Button label="Quitar filtros" onPress={handleClearFilters} />
          ) : (
            <Button label="Reintentar" onPress={feed.retry} />
          )}
        </ScreenState>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => String(item.linkageId)}
          stickySectionHeadersEnabled={false}
          renderSectionHeader={({ section }) => (
            <View style={[styles.sectionHeader, { backgroundColor: theme.background }]}>
              <Text
                role="heading"
                aria-level={2}
                style={[Type.heading, { color: theme.text }]}
              >
                {section.title}
              </Text>
            </View>
          )}
          renderItem={({ item }) => (
            <HistoryRow
              item={item}
              expanded={feed.expandedIds.has(item.linkageId)}
              onToggle={feed.toggleExpanded}
              onOpenLine={handleOpenLine}
            />
          )}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Spacing.five + insets.bottom },
            sections.length === 0 && styles.listEmptyContent,
          ]}
          ListEmptyComponent={emptyBlock}
          ListFooterComponent={listFooter}
          onEndReached={feed.loadMore}
          onEndReachedThreshold={0.4}
          refreshControl={
            <RefreshControl
              refreshing={feed.refreshing}
              onRefresh={() => void feed.refresh()}
              tintColor={theme.primary}
            />
          }
        />
      )}

      <FilterDialog
        visible={dateDialogOpen}
        title="Rango de fechas"
        options={DATE_RANGE_OPTIONS}
        value={datePreset}
        onSelect={setDatePreset}
        onClose={() => setDateDialogOpen(false)}
        returnFocusRef={dateChipRef}
      />

      <FilterDialog
        visible={lineDialogOpen}
        title="Filtrar por línea"
        options={lineDialogOptions}
        value={selectedLineId === null ? ALL_LINES_VALUE : String(selectedLineId)}
        onSelect={(val) => setSelectedLineId(parseLineFilterValue(val))}
        onClose={() => setLineDialogOpen(false)}
        returnFocusRef={lineChipRef}
        error={feed.linesError}
        onRetry={feed.retryLines}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  columnHeader: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  filtersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.three,
  },
  listContent: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  listEmptyContent: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  sectionHeader: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.two,
  },
});
