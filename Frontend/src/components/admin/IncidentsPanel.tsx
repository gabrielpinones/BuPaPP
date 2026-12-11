import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { ChoiceChip } from '@/components/driver/ChoiceChip';
import { Banner, BANNER_ICONS, Button, ConfirmDialog, ListFooter } from '@/components/ui';
import { Border, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';
import {
  getIncident,
  listAdminIncidents,
  notifyDrivers,
  notifyPassengers,
  resolveIncident,
  reviewIncident,
  type AdminIncident,
  type IncidentStatus,
  type NotifyResult,
} from '@/services/admin/incidents';
import { ApiError } from '@/services/api';

import { Empty, PagedFooter, Subtitle } from './async';
import { IncidentDetail } from './IncidentDetail';
import { incidentErrorText, notifyText } from './incidentRules';
import { dayTime, INCIDENT_STATUS, INCIDENT_TYPE, SEVERITY } from './labels';
import UnregisteredStops from './UnregisteredStops';
import type { SectionBodyProps } from './SectionBodies';
import { usePagedList } from './use-paged-list';
import { usePanelAction, useReloadable, type Confirm, type Notice } from './use-panel-action';

const PAGE_SIZE = 20;

type Tab = 'incidents' | 'unregistered';
type Filter = IncidentStatus | 'ALL';

const fetchFor = (status?: IncidentStatus) => (page: number) =>
  listAdminIncidents(page, PAGE_SIZE, { status });

// Una función por filtro, fija: usePagedList vuelve a la página 1 cuando cambia la que recibe.
const FILTERS: { key: Filter; label: string; empty: string; fetch: ReturnType<typeof fetchFor> }[] = [
  { key: 'OPEN', label: 'Abiertas', empty: 'No hay incidencias abiertas.', fetch: fetchFor('OPEN') },
  { key: 'REVIEWED', label: 'Revisadas', empty: 'No hay incidencias revisadas.', fetch: fetchFor('REVIEWED') },
  { key: 'RESOLVED', label: 'Resueltas', empty: 'No hay incidencias resueltas.', fetch: fetchFor('RESOLVED') },
  { key: 'ALL', label: 'Todas', empty: 'No hay incidencias registradas.', fetch: fetchFor() },
];

type Run = ReturnType<typeof usePanelAction>['run'];

const typeLabel = (i: AdminIncident) => INCIDENT_TYPE[i.type] ?? i.type;
const severityLabel = (i: AdminIncident) => (SEVERITY[i.severity] ?? i.severity).toLowerCase();
const statusLabel = (i: AdminIncident) => INCIDENT_STATUS[i.status] ?? i.status;

function NoticeBanner({ notice }: { notice: Notice }) {
  return (
    <Banner
      variant={notice.kind}
      icon={notice.kind === 'error' ? BANNER_ICONS.error : BANNER_ICONS.success}
      title={notice.text}
    />
  );
}

export default function IncidentsPanel({ onChanged, focus }: SectionBodyProps) {
  const [tab, setTab] = useState<Tab>('incidents');
  // Un aviso que apunta a una incidencia vuelve a la pestaña donde se fija.
  const [seenFocus, setSeenFocus] = useState(focus);
  if (seenFocus !== focus) {
    setSeenFocus(focus);
    if (focus?.incidentId !== undefined) setTab('incidents');
  }

  return (
    <View style={styles.wrapper}>
      <View role="radiogroup" accessibilityLabel="Mostrar" style={styles.chips}>
        <ChoiceChip
          label="Incidencias"
          selected={tab === 'incidents'}
          onPress={() => setTab('incidents')}
        />
        <ChoiceChip
          label="Paraderos sin registro"
          selected={tab === 'unregistered'}
          onPress={() => setTab('unregistered')}
        />
      </View>
      {/* Las dos quedan montadas: cambiar de pestaña no pierde las páginas cargadas ni el filtro. */}
      <View style={tab !== 'incidents' && styles.hidden}>
        <IncidentList onChanged={onChanged} focus={focus} />
      </View>
      <View style={tab !== 'unregistered' && styles.hidden}>
        <UnregisteredStops />
      </View>
    </View>
  );
}

function IncidentList({ onChanged, focus }: SectionBodyProps) {
  const theme = useTheme();
  const [filter, setFilter] = useState<Filter>('OPEN');
  const current = FILTERS.find((f) => f.key === filter) ?? FILTERS[0];
  const { items, total, loading, loadingMore, error, loadMore, reload, retry, replaceItem, hasMore } =
    usePagedList(current.fetch, (i) => i.id);
  const { notice, setNotice, busy, confirm, askConfirm, run } = usePanelAction();
  const [selected, setSelected] = useState<number | null>(null);
  // Incidencia de la última acción: su aviso se muestra en la fila y no arriba.
  const [noticeId, setNoticeId] = useState<number | null>(null);

  const actOn = (id: number) => {
    setNoticeId(id);
    return run;
  };

  // Reemplaza sin recargar: una incidencia que sale del filtro sigue visible con su estado nuevo.
  const replace = (next: AdminIncident) => {
    const previous = items.find((item) => item.id === next.id);
    replaceItem((item) => item.id === next.id, next, {
      moved: previous ? previous.status !== next.status : true,
    });
    onChanged();
  };

  const changeFilter = (next: Filter) => {
    setFilter(next);
    setSelected(null);
    setNotice(null);
  };

  const pinnedId = focus?.incidentId;
  const visible = pinnedId === undefined ? items : items.filter((i) => i.id !== pinnedId);
  const lostNotice =
    notice && noticeId !== pinnedId && !items.some((i) => i.id === noticeId) ? notice : null;

  const body = () => {
    if (loading) {
      return <Text style={[Type.body, { color: theme.text }]}>Cargando…</Text>;
    }
    if (items.length === 0 && error) {
      return (
        <ListFooter
          loading={false}
          loadingLabel="Cargando más"
          error={{ title: 'No se pudo cargar', message: error }}
          onRetry={() => void reload()}
        />
      );
    }
    if (visible.length === 0) {
      return (
        <Empty
          text={items.length > 0 ? 'No hay otras incidencias con este estado.' : current.empty}
        />
      );
    }
    return (
      <>
        {visible.map((i) => (
          <IncidentItem
            key={i.id}
            incident={i}
            open={selected === i.id}
            notice={notice && noticeId === i.id ? notice : null}
            onToggle={() => setSelected(selected === i.id ? null : i.id)}
          >
            <IncidentBody
              id={i.id}
              busy={busy}
              actOn={actOn}
              askConfirm={askConfirm}
              setNotice={setNotice}
              onChanged={replace}
            />
          </IncidentItem>
        ))}
        <PagedFooter
          count={items.length}
          total={total}
          hasMore={hasMore}
          loadingMore={loadingMore}
          error={error}
          onLoadMore={() => void loadMore()}
          onRetry={() => void retry()}
          style={styles.more}
        />
      </>
    );
  };

  return (
    <View style={styles.wrapper}>
      <View role="radiogroup" accessibilityLabel="Estado" style={styles.chips}>
        {FILTERS.map((f) => (
          <ChoiceChip
            key={f.key}
            label={f.label}
            selected={filter === f.key}
            onPress={() => changeFilter(f.key)}
          />
        ))}
      </View>
      {lostNotice && <NoticeBanner notice={lostNotice} />}
      {pinnedId !== undefined && (
        <PinnedIncident
          key={pinnedId}
          id={pinnedId}
          notice={notice && noticeId === pinnedId ? notice : null}
          busy={busy}
          actOn={actOn}
          askConfirm={askConfirm}
          setNotice={setNotice}
          onChanged={replace}
        />
      )}
      {body()}
      <ConfirmDialog
        visible={confirm?.open ?? false}
        title={confirm?.title ?? ''}
        message={confirm?.message}
        confirmLabel={confirm?.confirmLabel ?? 'Confirmar'}
        cancelLabel="Volver"
        loading={busy}
        onConfirm={() => confirm?.onConfirm()}
        onCancel={() => askConfirm(null)}
      />
    </View>
  );
}

const pinnedErrorText = (e: unknown) => {
  if (e instanceof ApiError) return e.status === 404 ? 'La incidencia ya no existe.' : e.message;
  return 'No se pudo cargar la incidencia.';
};

// Incidencia abierta desde un aviso: va fija arriba de la lista, con su detalle desplegado.
function PinnedIncident({
  id,
  notice,
  busy,
  actOn,
  askConfirm,
  setNotice,
  onChanged,
}: {
  id: number;
  notice: Notice | null;
  busy: boolean;
  actOn: (id: number) => Run;
  askConfirm: (next: Confirm | null) => void;
  setNotice: (notice: Notice | null) => void;
  onChanged: (next: AdminIncident) => void;
}) {
  const [state, setState] = useState<{ data: AdminIncident | null; error: string | null }>({
    data: null,
    error: null,
  });
  const [open, setOpen] = useState(true);

  useEffect(() => {
    let active = true;
    getIncident(id).then(
      (data) => {
        if (active) setState({ data, error: null });
      },
      (e: unknown) => {
        if (active) setState({ data: null, error: pinnedErrorText(e) });
      },
    );
    return () => {
      active = false;
    };
  }, [id]);

  if (state.error) {
    return <Banner variant="error" icon={BANNER_ICONS.error} title={state.error} />;
  }
  if (!state.data) return null;

  const apply = (next: AdminIncident) => {
    setState({ data: next, error: null });
    onChanged(next);
  };

  return (
    <View style={styles.pinned}>
      <Subtitle text="Incidencia del aviso" />
      <IncidentItem
        incident={state.data}
        open={open}
        notice={notice}
        onToggle={() => setOpen(!open)}
      >
        <IncidentBody
          id={id}
          busy={busy}
          actOn={actOn}
          askConfirm={askConfirm}
          setNotice={setNotice}
          onChanged={apply}
        />
      </IncidentItem>
    </View>
  );
}

function IncidentItem({
  incident: i,
  open,
  notice,
  onToggle,
  children,
}: {
  incident: AdminIncident;
  open: boolean;
  notice: Notice | null;
  onToggle: () => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  const focus = useKeyboardFocusRing();
  const vehicle = i.vehicleIdentifier ?? `#${i.vehicleId}`;
  const driver = i.driverName ?? 'Conductor sin nombre';
  const headRef = useRef<ComponentRef<typeof Pressable>>(null);
  const shownStatus = useRef(i.status);

  // El botón de la acción desaparece con el estado nuevo: el foco vuelve a la cabecera.
  useEffect(() => {
    if (shownStatus.current === i.status) return;
    shownStatus.current = i.status;
    if (open && Platform.OS === 'web') headRef.current?.focus();
  }, [i.status, open]);

  return (
    <View style={[styles.row, { borderTopColor: theme.border }]}>
      <Pressable
        ref={headRef}
        role="button"
        accessibilityLabel={`${typeLabel(i)} · gravedad ${severityLabel(i)} · ${statusLabel(i)}: ${i.description}. ${driver}, vehículo ${vehicle}, ${dayTime(i.reportedAt)}${i.lineCode ? `, línea ${i.lineCode}` : ''}`}
        aria-expanded={open}
        onPress={onToggle}
        {...focus.handlers}
        style={[styles.rowHead, focus.ringStyle]}
      >
        <Text style={[Type.bodyStrong, { color: theme.text }]}>
          {`${typeLabel(i)} · Gravedad ${severityLabel(i)}`}
        </Text>
        <Text style={[Type.caption, { color: theme.text }]}>
          {`${driver} · Vehículo ${vehicle}`}
        </Text>
        <Text style={[Type.caption, { color: theme.text }]}>
          {`${statusLabel(i)} · ${dayTime(i.reportedAt)}${i.lineCode ? ` · Línea ${i.lineCode}` : ''}`}
        </Text>
      </Pressable>
      {notice && <NoticeBanner notice={notice} />}
      {open && children}
    </View>
  );
}

function IncidentBody({
  id,
  busy,
  actOn,
  askConfirm,
  setNotice,
  onChanged,
}: {
  id: number;
  busy: boolean;
  actOn: (id: number) => Run;
  askConfirm: (next: Confirm | null) => void;
  setNotice: (notice: Notice | null) => void;
  onChanged: (next: AdminIncident) => void;
}) {
  const theme = useTheme();
  const load = useCallback(() => getIncident(id), [id]);
  const { data, error, reload, update } = useReloadable(load);

  if (!data) {
    if (!error) {
      return <Text style={[Type.body, { color: theme.text }]}>Cargando detalle…</Text>;
    }
    return (
      <View style={styles.wrapper}>
        <Text style={[Type.body, { color: theme.text }]}>{error}</Text>
        <Button label="Reintentar" variant="secondary" fullWidth={false} onPress={reload} />
      </View>
    );
  }

  const apply = (next: AdminIncident) => {
    update(() => next);
    onChanged(next);
  };

  const onError = (e: unknown) => {
    if (!(e instanceof ApiError)) return false;
    setNotice({ kind: 'error', text: incidentErrorText(e.code, e.message) });
    // 409: otro admin la cambió. Se trae el estado real para no ofrecer acciones que ya no aplican.
    if (e.status === 409) void getIncident(id).then(apply, reload);
    return true;
  };

  // El texto depende de cuántos recibieron el aviso: se fija al llegar la respuesta.
  const notify = (
    send: (id: number) => Promise<NotifyResult>,
    kind: 'drivers' | 'passengers',
  ) =>
    void actOn(id)(
      () => send(id),
      '',
      (res) => {
        apply(res);
        setNotice({ kind: 'success', text: notifyText(kind, res.notifiedCount) });
      },
      onError,
    );

  return (
    <IncidentDetail
      key={id}
      incident={data}
      busy={busy}
      onReview={(note) =>
        void actOn(id)(
          () => reviewIncident(id, note, data.adminNote),
          'Incidencia marcada como revisada.',
          apply,
          onError,
        )
      }
      onResolve={(note) =>
        askConfirm({
          title: 'Resolver la incidencia',
          message: 'Quedará como resuelta y ya no se podrán enviar avisos desde aquí.',
          confirmLabel: 'Resolver incidencia',
          onConfirm: () =>
            void actOn(id)(
              () => resolveIncident(id, note, data.adminNote),
              'Incidencia resuelta.',
              apply,
              onError,
            ),
        })
      }
      onNotifyDrivers={() =>
        askConfirm({
          title: 'Avisar a los conductores del recorrido',
          message: 'Llega a los conductores con un viaje en curso en el mismo recorrido, salvo quien la reportó.',
          confirmLabel: 'Enviar aviso',
          onConfirm: () => notify(notifyDrivers, 'drivers'),
        })
      }
      onNotifyPassengers={() =>
        askConfirm({
          title: data.lineCode
            ? `Avisar a los pasajeros de la línea ${data.lineCode}`
            : 'Avisar a los pasajeros de la línea',
          message:
            'Llega a quienes están vinculados a un viaje en curso del recorrido y a quienes tienen la línea en favoritos.',
          confirmLabel: 'Enviar aviso',
          onConfirm: () => notify(notifyPassengers, 'passengers'),
        })
      }
    />
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: Spacing.three },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  row: { borderTopWidth: Border.thin, paddingTop: Spacing.two, gap: Spacing.two },
  rowHead: {
    gap: Spacing.one,
    minHeight: Touch.min,
    justifyContent: 'center',
    borderRadius: Radius.sm,
  },
  more: { marginTop: Spacing.three },
  pinned: { gap: Spacing.two },
  hidden: { display: 'none' },
});
