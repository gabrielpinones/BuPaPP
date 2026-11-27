import { useRouter } from 'expo-router';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  History,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { LineCode } from '@/components/network/LineCode';
import {
  computeHistoryDateRange,
  DATE_RANGE_OPTIONS,
  describeEndReason,
  describeHistoryLoadError,
  describeLinesFilterError,
  FilterDialog,
  formatHistoryDayHeading,
  formatTimeChile,
  formatTripRange,
  getDayKeyChile,
  useKeyboardFocusRing,
  type DateRangePreset,
  type FilterOption,
  type HistoryErrorCopy,
  type ScreenErrorCopy,
} from '@/components/notices';
import { historyCopy } from '@/components/passenger/stopRequestCopy';
import { Banner, Button, ScreenHeader } from '@/components/ui';
import { Border, MaxContentWidth, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getHistory, type HistoryItem, type HistoryStopRequest } from '@/services/meService';
import { getLines, type LineSummary } from '@/services/networkService';

const PAGE_SIZE = 20;
const ALL_LINES_VALUE = 'all' as const;

interface HistorySection {
  key: string;
  title: string;
  data: HistoryItem[];
}

function formatRequestStatus(request: HistoryStopRequest): string {
  const stopName = request.stop?.name ?? 'Paradero';
  if (request.status === 'CLOSED' && request.closeReason) {
    return historyCopy.closed(request.closeReason, stopName);
  }
  if (request.status === 'SENT' || request.status === 'NEXT') {
    return historyCopy.open[request.status];
  }
  return '';
}

function groupHistoryByDay(items: HistoryItem[]): HistorySection[] {
  const sections: HistorySection[] = [];
  const byDay = new Map<string, HistorySection>();
  const now = new Date();

  for (const item of items) {
    const dayKey = getDayKeyChile(item.linkedAt);
    let section = byDay.get(dayKey);
    if (!section) {
      section = {
        key: dayKey,
        title: formatHistoryDayHeading(dayKey, now),
        data: [],
      };
      byDay.set(dayKey, section);
      sections.push(section);
    }
    section.data.push(item);
  }

  return sections;
}

function FilterChip({
  chipRef,
  label,
  accessibilityLabel,
  active,
  leadingCalendar = false,
  onPress,
}: {
  chipRef: RefObject<ComponentRef<typeof Pressable> | null>;
  label: string;
  accessibilityLabel: string;
  active: boolean;
  leadingCalendar?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { handlers, ringStyle } = useKeyboardFocusRing();

  return (
    <Pressable
      ref={chipRef}
      role="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      {...handlers}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: active ? theme.surface : theme.background,
          borderColor: theme.border,
          borderWidth: active ? Border.strong : Border.thin,
        },
        pressed && styles.pressed,
        ringStyle,
      ]}
    >
      {leadingCalendar ? (
        <Calendar size={18} color={theme.text} strokeWidth={2} aria-hidden />
      ) : null}
      <Text
        numberOfLines={1}
        style={[
          Type.label,
          { color: theme.text, fontWeight: active ? '700' : '600' },
        ]}
      >
        {label}
      </Text>
      <ChevronDown size={18} color={theme.text} strokeWidth={2} aria-hidden />
    </Pressable>
  );
}

function HistoryRow({
  item,
  expanded,
  onToggle,
  onOpenLine,
}: {
  item: HistoryItem;
  expanded: boolean;
  onToggle: (linkageId: number) => void;
  onOpenLine: (lineId: number) => void;
}) {
  const theme = useTheme();
  const { handlers, ringStyle } = useKeyboardFocusRing();

  const line = item.line ?? null;
  const requests = item.requests ?? [];
  const latestRequest = requests.length > 0 ? requests[requests.length - 1] : null;
  const latestStopName = latestRequest?.stop?.name ?? 'Paradero';
  const latestStatus = latestRequest ? formatRequestStatus(latestRequest) : '';
  const timeRange = formatTripRange(item.linkedAt, item.unlinkedAt);
  const startTime = formatTimeChile(item.linkedAt);
  const endTime = item.unlinkedAt ? formatTimeChile(item.unlinkedAt) : null;
  const directionLabel =
    item.direction === 'OUTBOUND' ? 'Ida' : item.direction === 'INBOUND' ? 'Vuelta' : null;
  const endReasonText = describeEndReason(item.endReason);

  const summaryLabel = [
    line ? `Línea ${line.code}, ${line.name}.` : 'Viaje.',
    latestRequest
      ? `${historyCopy.requested(latestStopName)}. ${latestStatus}.`
      : `${historyCopy.noRequest}.`,
    timeRange,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <View style={[styles.rowContainer, { borderBottomColor: theme.border }]}>
      <Pressable
        role="button"
        aria-expanded={expanded}
        accessibilityState={{ expanded }}
        accessibilityLabel={summaryLabel}
        accessibilityHint={expanded ? 'Oculta el detalle del viaje' : 'Muestra el detalle del viaje'}
        onPress={() => onToggle(item.linkageId)}
        {...handlers}
        style={({ pressed }) => [
          styles.rowHeader,
          pressed && styles.pressed,
          ringStyle,
        ]}
      >
        {line ? (
          <LineCode code={line.code} color={line.color} />
        ) : (
          <View
            aria-hidden
            style={[
              styles.fallbackCode,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[Type.bodyStrong, { color: theme.text }]}>—</Text>
          </View>
        )}

        <View style={styles.rowBody}>
          <View style={styles.rowTitleLine}>
            <Text style={[Type.bodyStrong, styles.lineName, { color: theme.text }]}>
              {line ? line.name : 'Línea sin información'}
            </Text>
            {expanded ? (
              <ChevronUp size={20} color={theme.text} strokeWidth={2} aria-hidden />
            ) : (
              <ChevronDown size={20} color={theme.text} strokeWidth={2} aria-hidden />
            )}
          </View>

          {latestRequest ? (
            <>
              <Text style={[Type.body, { color: theme.text }]}>
                {historyCopy.requested(latestStopName)}
              </Text>
              {latestStatus ? (
                <Text style={[Type.caption, { color: theme.textSecondary }]}>
                  {latestStatus}
                </Text>
              ) : null}
              {requests.length > 1 ? (
                <Text style={[Type.caption, { color: theme.textSecondary }]}>
                  {`${requests.length} solicitudes en este viaje`}
                </Text>
              ) : null}
            </>
          ) : (
            <Text style={[Type.body, { color: theme.textSecondary }]}>
              {historyCopy.noRequest}
            </Text>
          )}

          <Text style={[Type.caption, { color: theme.textSecondary }]}>{timeRange}</Text>
        </View>
      </Pressable>

      {expanded ? (
        <View
          style={[
            styles.detailBox,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          {directionLabel ? (
            <Text style={[Type.body, { color: theme.text }]}>
              {`Sentido: ${directionLabel}`}
            </Text>
          ) : null}

          <Text style={[Type.body, { color: theme.text }]}>
            {endTime ? `Inicio: ${startTime} · Término: ${endTime}` : `Inicio: ${startTime}`}
          </Text>

          <Text style={[Type.body, { color: theme.text }]}>{endReasonText}</Text>

          {requests.length > 0 ? (
            <View style={styles.requestsBlock}>
              <Text style={[Type.label, { color: theme.text }]}>Solicitudes de parada</Text>
              {requests.map((request) => {
                const stopName = request.stop?.name ?? 'Paradero';
                const stopCode = request.stop?.code;
                const requestedTime = formatTimeChile(request.requestedAt);
                const statusText = formatRequestStatus(request);
                return (
                  <View key={request.id} style={styles.requestItem}>
                    <Text style={[Type.body, { color: theme.text }]}>
                      {`${stopName}${stopCode ? ` (${stopCode})` : ''}${requestedTime ? ` · ${requestedTime}` : ''}`}
                    </Text>
                    {statusText ? (
                      <Text style={[Type.caption, { color: theme.textSecondary }]}>
                        {statusText}
                      </Text>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : null}

          {line ? (
            <View style={styles.detailAction}>
              <Button
                label={`Ver recorrido de la línea ${line.code}`}
                variant="secondary"
                onPress={() => onOpenLine(line.id)}
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export default function HistorialScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const [datePreset, setDatePreset] = useState<DateRangePreset>('30d');
  const [selectedLineId, setSelectedLineId] = useState<number | null>(null);
  const [dateDialogOpen, setDateDialogOpen] = useState(false);
  const [lineDialogOpen, setLineDialogOpen] = useState(false);

  const [lines, setLines] = useState<LineSummary[]>([]);
  const [linesError, setLinesError] = useState<ScreenErrorCopy | null>(null);
  const [linesAttempt, setLinesAttempt] = useState(0);

  const [items, setItems] = useState<HistoryItem[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<HistoryErrorCopy | null>(null);
  const [moreError, setMoreError] = useState<HistoryErrorCopy | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<number>>(() => new Set());
  const [attempt, setAttempt] = useState(0);

  const queryKey = `${datePreset}|${selectedLineId ?? 'all'}|${attempt}`;
  const loading = loadedKey !== queryKey;

  const queryKeyRef = useRef(queryKey);
  const loadingMoreRef = useRef(false);
  const mountedRef = useRef(true);
  const dateChipRef = useRef<ComponentRef<typeof Pressable> | null>(null);
  const lineChipRef = useRef<ComponentRef<typeof Pressable> | null>(null);

  useEffect(() => {
    queryKeyRef.current = queryKey;
  }, [queryKey]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    getLines()
      .then((data) => {
        if (!active) return;
        setLines(data);
        setLinesError(null);
      })
      .catch(() => {
        if (!active) return;
        setLinesError(describeLinesFilterError());
      });
    return () => {
      active = false;
    };
  }, [linesAttempt]);

  useEffect(() => {
    let active = true;
    const range = computeHistoryDateRange(datePreset);
    getHistory({
      page: 1,
      pageSize: PAGE_SIZE,
      from: range.from,
      to: range.to,
      lineId: selectedLineId ?? undefined,
    })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setPage(res.page);
        setTotal(res.total);
        setExpandedIds(new Set());
        setLoadError(null);
        setMoreError(null);
        setLoadedKey(queryKey);
      })
      .catch((error) => {
        if (!active) return;
        setItems([]);
        setLoadError(describeHistoryLoadError(error));
        setMoreError(null);
        setLoadedKey(queryKey);
      });
    return () => {
      active = false;
    };
  }, [queryKey, datePreset, selectedLineId]);

  const handleRefresh = useCallback(async () => {
    const expectedKey = queryKey;
    setRefreshing(true);
    setMoreError(null);
    try {
      const range = computeHistoryDateRange(datePreset);
      const res = await getHistory({
        page: 1,
        pageSize: PAGE_SIZE,
        from: range.from,
        to: range.to,
        lineId: selectedLineId ?? undefined,
      });
      if (!mountedRef.current || queryKeyRef.current !== expectedKey) return;
      setItems(res.items);
      setPage(res.page);
      setTotal(res.total);
      setExpandedIds(new Set());
      setLoadError(null);
      setLoadedKey(expectedKey);
    } catch (error) {
      if (!mountedRef.current || queryKeyRef.current !== expectedKey) return;
      setLoadError(describeHistoryLoadError(error));
    } finally {
      if (mountedRef.current && queryKeyRef.current === expectedKey) {
        setRefreshing(false);
      }
    }
  }, [datePreset, queryKey, selectedLineId]);

  const loadNextPage = useCallback(async () => {
    if (loading || loadingMoreRef.current) return;
    if (items.length >= total) return;

    const expectedKey = queryKey;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const range = computeHistoryDateRange(datePreset);
      const res = await getHistory({
        page: page + 1,
        pageSize: PAGE_SIZE,
        from: range.from,
        to: range.to,
        lineId: selectedLineId ?? undefined,
      });
      if (!mountedRef.current || queryKeyRef.current !== expectedKey) return;
      setItems((prev) => {
        const seen = new Set(prev.map((entry) => entry.linkageId));
        const additions = res.items.filter((entry) => !seen.has(entry.linkageId));
        return additions.length > 0 ? [...prev, ...additions] : prev;
      });
      setPage(res.page);
      setTotal(res.total);
    } catch (error) {
      if (!mountedRef.current || queryKeyRef.current !== expectedKey) return;
      setMoreError(describeHistoryLoadError(error));
    } finally {
      loadingMoreRef.current = false;
      if (mountedRef.current) setLoadingMore(false);
    }
  }, [datePreset, items.length, loading, page, queryKey, selectedLineId, total]);

  const handleLoadMore = useCallback(() => {
    if (moreError) return;
    void loadNextPage();
  }, [loadNextPage, moreError]);

  const handleToggleRow = useCallback((linkageId: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(linkageId)) next.delete(linkageId);
      else next.add(linkageId);
      return next;
    });
  }, []);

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

  const sections = useMemo(() => groupHistoryByDay(items), [items]);

  const dateLabel =
    DATE_RANGE_OPTIONS.find((item) => item.value === datePreset)?.label ?? 'Últimos 30 días';

  const selectedLine = useMemo(
    () => lines.find((line) => line.id === selectedLineId) ?? null,
    [lines, selectedLineId],
  );

  const lineChipLabel = selectedLine ? `Línea ${selectedLine.code}` : 'Todas las líneas';

  const dateDialogOptions = useMemo<FilterOption<DateRangePreset>[]>(
    () => DATE_RANGE_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label })),
    [],
  );

  const lineDialogOptions = useMemo<FilterOption<string>[]>(
    () => [
      { value: ALL_LINES_VALUE, label: 'Todas las líneas' },
      ...lines.map((line) => ({
        value: String(line.id),
        label: `Línea ${line.code}: ${line.name}`,
        lineBadge: { code: line.code, color: line.color },
      })),
    ],
    [lines],
  );

  const hasActiveFilters = datePreset !== 'all' || selectedLineId !== null;

  const emptyBlock = hasActiveFilters ? (
    <View style={styles.empty}>
      <History size={40} color={theme.text} strokeWidth={2} aria-hidden />
      <Text
        role="heading"
        aria-level={2}
        style={[Type.title, styles.centerText, { color: theme.text }]}
      >
        No hay viajes con estos filtros
      </Text>
      <Text style={[Type.body, styles.centerText, { color: theme.textSecondary }]}>
        Prueba con otro rango de fechas o con todas las líneas.
      </Text>
      <Button
        label="Quitar filtros"
        variant="secondary"
        fullWidth={false}
        style={styles.centerButton}
        onPress={handleClearFilters}
      />
    </View>
  ) : (
    <View style={styles.empty}>
      <History size={40} color={theme.text} strokeWidth={2} aria-hidden />
      <Text
        role="heading"
        aria-level={2}
        style={[Type.title, styles.centerText, { color: theme.text }]}
      >
        Aún no tienes viajes
      </Text>
      <Text style={[Type.body, styles.centerText, { color: theme.textSecondary }]}>
        Cuando subas a un bus con tu cuenta, tus viajes aparecerán aquí.
      </Text>
      <Button
        label="Subir al bus"
        fullWidth={false}
        style={styles.centerButton}
        onPress={() => router.push('/viaje')}
      />
    </View>
  );

  const listFooter = loadingMore ? (
    <View style={styles.footer}>
      <ActivityIndicator
        size="small"
        color={theme.primary}
        accessibilityLabel="Cargando más viajes"
      />
      <Text style={[Type.caption, { color: theme.textSecondary }]}>Cargando más viajes…</Text>
    </View>
  ) : moreError ? (
    <View style={styles.footerError}>
      <Banner
        variant="error"
        icon={CircleAlert}
        title={moreError.title}
        message={moreError.message}
      />
      <Button
        label="Reintentar"
        variant="secondary"
        fullWidth={false}
        style={styles.centerButton}
        onPress={() => void loadNextPage()}
      />
    </View>
  ) : undefined;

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

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator
            size="large"
            color={theme.primary}
            accessibilityLabel="Cargando tu historial de viajes"
          />
          <Text style={[Type.body, { color: theme.text }]}>Cargando tu historial…</Text>
        </View>
      ) : loadError ? (
        <View style={styles.errorState}>
          <Banner
            variant="error"
            icon={CircleAlert}
            title={loadError.title}
            message={loadError.message}
          />
          {loadError.kind === 'forbidden' ? (
            <Button label="Iniciar sesión" onPress={() => router.push('/login')} />
          ) : loadError.kind === 'validation' ? (
            <Button label="Quitar filtros" onPress={handleClearFilters} />
          ) : (
            <Button label="Reintentar" onPress={() => setAttempt((n) => n + 1)} />
          )}
        </View>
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
              expanded={expandedIds.has(item.linkageId)}
              onToggle={handleToggleRow}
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
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.4}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void handleRefresh()}
              tintColor={theme.primary}
            />
          }
        />
      )}

      <FilterDialog
        visible={dateDialogOpen}
        title="Rango de fechas"
        options={dateDialogOptions}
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
        onSelect={(val) => {
          if (val === ALL_LINES_VALUE) {
            setSelectedLineId(null);
          } else {
            const parsed = Number(val);
            setSelectedLineId(Number.isInteger(parsed) && parsed > 0 ? parsed : null);
          }
        }}
        onClose={() => setLineDialogOpen(false)}
        returnFocusRef={lineChipRef}
        error={linesError}
        onRetry={() => setLinesAttempt((n) => n + 1)}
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
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + Spacing.half,
    minHeight: Touch.min,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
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
  rowContainer: {
    borderBottomWidth: Border.thin,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    gap: Spacing.three,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.three,
    minHeight: Touch.min,
    borderRadius: Radius.sm,
  },
  fallbackCode: {
    minWidth: 56,
    minHeight: 40,
    borderWidth: Border.thin,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
    gap: Spacing.one,
  },
  rowTitleLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  lineName: {
    flex: 1,
    minWidth: 0,
  },
  detailBox: {
    borderWidth: Border.thin,
    borderRadius: Radius.md,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  requestsBlock: {
    gap: Spacing.two,
    paddingTop: Spacing.one,
  },
  requestItem: {
    gap: Spacing.half,
  },
  detailAction: {
    paddingTop: Spacing.one,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
  },
  errorState: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
  },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.five,
  },
  centerText: {
    textAlign: 'center',
  },
  centerButton: {
    alignSelf: 'center',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.four,
  },
  footerError: {
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.three,
  },
  pressed: {
    transform: [{ scale: 0.98 }],
  },
});
