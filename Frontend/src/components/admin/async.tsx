import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { Banner, BANNER_ICONS, Button, ListFooter } from '@/components/ui';
import { Border, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/services/api';

export type LoadState<T> = { data: T | null; error: string | null };

export function useLoad<T>(load: () => Promise<T>): LoadState<T> {
  const [state, setState] = useState<LoadState<T>>({ data: null, error: null });

  useEffect(() => {
    let active = true;
    load()
      .then((data) => {
        if (active) setState({ data, error: null });
      })
      .catch((e) => {
        if (active) {
          setState({
            data: null,
            error: e instanceof ApiError ? e.message : 'No se pudo cargar la información.',
          });
        }
      });
    return () => {
      active = false;
    };
  }, [load]);

  return state;
}

export function Async<T>({
  state,
  children,
}: {
  state: LoadState<T>;
  children: (data: T) => ReactNode;
}) {
  const theme = useTheme();
  if (state.error) {
    return (
      <Banner
        variant="error"
        icon={BANNER_ICONS.error}
        title="No se pudo cargar"
        message={state.error}
      />
    );
  }
  if (!state.data) {
    return <Text style={[Type.body, { color: theme.text }]}>Cargando…</Text>;
  }
  return <>{children(state.data)}</>;
}

export function Row({ title, lines }: { title: string; lines: string[] }) {
  const theme = useTheme();
  return (
    <View style={[styles.row, { borderTopColor: theme.border }]}>
      <Text style={[Type.bodyStrong, { color: theme.text }]}>{title}</Text>
      {lines.map((line, i) => (
        <Text key={i} style={[Type.caption, { color: theme.text }]}>
          {line}
        </Text>
      ))}
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  const theme = useTheme();
  return <Text style={[Type.body, { color: theme.text }]}>{text}</Text>;
}

export function Subtitle({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <Text role="heading" style={[Type.label, styles.subtitle, { color: theme.text }]}>
      {text}
    </Text>
  );
}

export function PagedFooter({
  count,
  total,
  hasMore,
  loadingMore,
  error,
  onLoadMore,
  onRetry,
  style,
}: {
  count: number;
  total: number;
  hasMore: boolean;
  loadingMore: boolean;
  error: string | null;
  onLoadMore: () => void;
  onRetry: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <>
      {hasMore && !loadingMore && !error ? (
        <Button
          label={`Ver más (${count} de ${total})`}
          variant="secondary"
          style={style}
          onPress={onLoadMore}
        />
      ) : null}
      <ListFooter
        loading={loadingMore}
        loadingLabel="Cargando más"
        error={error ? { title: 'No se pudo cargar', message: error } : null}
        onRetry={onRetry}
      />
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: Spacing.one,
    borderTopWidth: Border.thin,
    paddingTop: Spacing.two,
    marginTop: Spacing.two,
  },
  subtitle: { marginTop: Spacing.two },
});
