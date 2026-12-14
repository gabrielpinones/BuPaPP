import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { LABELS as DIRECTION_LABELS } from '@/components/network/DirectionTabs';
import { LineCode } from '@/components/network/LineCode';
import { historyCopy } from '@/components/passenger/stopRequestCopy';
import { Button } from '@/components/ui';
import { Border, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';
import type { HistoryItem } from '@/services/meService';

import { formatRequestStatus, formatTimeChile, formatTripRange } from './formatters';
import { describeEndReason } from './noticeMeta';

export interface HistoryRowProps {
  item: HistoryItem;
  expanded: boolean;
  onToggle: (linkageId: number) => void;
  onOpenLine: (lineId: number) => void;
}

export function HistoryRow({ item, expanded, onToggle, onOpenLine }: HistoryRowProps) {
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
  const directionLabel = item.direction ? DIRECTION_LABELS[item.direction] : null;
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

const styles = StyleSheet.create({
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
  pressed: {
    transform: [{ scale: 0.98 }],
  },
});
