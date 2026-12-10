import { Plus } from 'lucide-react-native';
import { useCallback, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Banner, BANNER_ICONS, Button, ConfirmDialog } from '@/components/ui';
import { Border, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';
import {
  createLine,
  createRoute,
  deactivateLine,
  deactivateRoute,
  deleteLine,
  deleteRoute,
  getAdminLine,
  reactivateLine,
  reactivateRoute,
  recalculateRoute,
  suspendLine,
  updateLine,
  updateRoute,
  type AdminLine,
  type AdminStop,
  type LineChanges,
  type LineStatusRecord,
  type NewLine,
  type NewRoute,
  type RouteChanges,
} from '@/services/admin/network';
import { ApiError } from '@/services/api';
import type { LineRoute, RouteDirection } from '@/services/networkService';

import { Empty } from './async';
import { LINE_STATUS } from './labels';
import { LineForm } from './LineForm';
import {
  affectedTripsCount,
  lineActions,
  routeActions,
  scheduleSummary,
  tripsCancelText,
} from './networkRules';
import { RouteEditor } from './RouteEditor';
import { SuspendLineForm } from './SuspendLineForm';
import { usePanelAction, useReloadable, type Notice, type Reloadable } from './use-panel-action';

// Un solo formulario abierto a la vez: el de alta va arriba y los demás dentro de su fila.
type Editing =
  | { kind: 'create' }
  | { kind: 'edit'; lineId: number }
  | { kind: 'suspend'; lineId: number }
  | { kind: 'route'; lineId: number; route?: LineRoute }
  | null;

const DIRECTIONS: RouteDirection[] = ['OUTBOUND', 'INBOUND'];
const DIRECTION_LABEL: Record<RouteDirection, string> = { OUTBOUND: 'Ida', INBOUND: 'Vuelta' };
const GEOMETRY_LABEL = { READY: 'trazado listo', PENDING: 'trazado pendiente', FAILED: 'trazado falló' };

const WARNING = 'Si la desactivas, esos viajes se cancelarán y se avisará a sus conductores.';

function cancelMessage(e: unknown): string {
  const n = affectedTripsCount(e instanceof ApiError ? e.details : undefined);
  return n !== null && n > 0 ? `${WARNING} ${tripsCancelText(n)}` : WARNING;
}

const isCode = (e: unknown, code: string) => e instanceof ApiError && e.code === code;
const lineOf = (editing: Editing) => (editing && 'lineId' in editing ? editing.lineId : null);

function NoticeBanner({ notice }: { notice: Notice }) {
  return (
    <Banner
      variant={notice.kind}
      icon={notice.kind === 'error' ? BANNER_ICONS.error : BANNER_ICONS.success}
      title={notice.text}
    />
  );
}

export function NetworkLines({
  lines,
  stops,
}: {
  lines: Reloadable<AdminLine[]>;
  stops: Reloadable<AdminStop[]>;
}) {
  const theme = useTheme();
  const { notice, busy, confirm, askConfirm, run, setNotice } = usePanelAction();
  const [editing, setEditing] = useState<Editing>(null);
  const [formKey, setFormKey] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  // Línea donde ocurrió la última acción: su aviso se muestra en la fila y no arriba.
  const [noticeLine, setNoticeLine] = useState<number | null>(null);
  // Sube tras cada cambio para que la fila abierta vuelva a pedir su detalle.
  const [detailVersion, setDetailVersion] = useState(0);

  const replaceLine = (record: LineStatusRecord & Partial<AdminLine>) => {
    lines.update((items) => items.map((l) => (l.id === record.id ? { ...l, ...record } : l)));
    setDetailVersion((v) => v + 1);
  };
  const refresh = () => {
    lines.reload();
    setDetailVersion((v) => v + 1);
  };

  const open = (next: Editing) => {
    setNotice(null);
    setNoticeLine(lineOf(next));
    setFormKey((k) => k + 1);
    setEditing(next);
  };

  // Las acciones de una fila anotan su línea para mostrar el aviso ahí.
  const actOn = (lineId: number | null) => {
    setNoticeLine(lineId);
    return run;
  };

  const close = (ok: boolean) => {
    if (ok) setEditing(null);
  };

  const deactivate = (line: AdminLine, force = false): Promise<boolean> =>
    actOn(line.id)(
      () => deactivateLine(line.id, force),
      'Línea desactivada.',
      replaceLine,
      (e) => {
        if (force || !isCode(e, 'LINE_HAS_FUTURE_TRIPS')) return false;
        askConfirm({
          title: `La línea ${line.code} tiene viajes programados`,
          message: cancelMessage(e),
          confirmLabel: 'Desactivar y cancelar viajes',
          onConfirm: () => void deactivate(line, true),
        });
        return true;
      },
    );

  const deactivateRouteOf = (line: AdminLine, route: LineRoute, force = false): Promise<boolean> =>
    actOn(line.id)(
      () => deactivateRoute(route.id, force),
      'Recorrido desactivado.',
      refresh,
      (e) => {
        if (force || !isCode(e, 'ROUTE_HAS_FUTURE_TRIPS')) return false;
        askConfirm({
          title: `La ${DIRECTION_LABEL[route.direction].toLowerCase()} de la línea ${line.code} tiene viajes programados`,
          message: cancelMessage(e),
          confirmLabel: 'Desactivar y cancelar viajes',
          onConfirm: () => void deactivateRouteOf(line, route, true),
        });
        return true;
      },
    );

  return (
    <View style={styles.wrapper}>
      {notice && noticeLine === null && <NoticeBanner notice={notice} />}
      {lines.data !== null && lines.error && (
        <Banner variant="error" icon={BANNER_ICONS.error} title={`No se pudo actualizar la lista: ${lines.error}`} />
      )}

      {editing?.kind === 'create' ? (
        <LineForm
          key={formKey}
          busy={busy}
          onCancel={() => setEditing(null)}
          onSubmit={(data) =>
            void actOn(null)(() => createLine(data as NewLine), 'Línea creada.', refresh).then(close)
          }
        />
      ) : (
        <Button
          label="Crear línea"
          icon={Plus}
          variant="secondary"
          disabled={busy || editing !== null}
          onPress={() => open({ kind: 'create' })}
        />
      )}

      {lines.data === null ? (
        <Text style={[Type.body, { color: theme.text }]}>{lines.error ?? 'Cargando líneas…'}</Text>
      ) : lines.data.length === 0 ? (
        <Empty text="No hay líneas registradas." />
      ) : (
        lines.data.map((l) => {
          const here = lineOf(editing) === l.id ? editing : null;
          return (
            <LineItem
              key={l.id}
              line={l}
              open={selected === l.id}
              busy={busy}
              locked={editing !== null}
              // Con un formulario abierto en esta fila, colapsarla perdería lo escrito.
              pinned={here !== null}
              notice={notice && noticeLine === l.id ? notice : null}
              form={
                here?.kind === 'edit' ? (
                  <LineForm
                    key={formKey}
                    line={l}
                    busy={busy}
                    onCancel={() => setEditing(null)}
                    onSubmit={(data) =>
                      void actOn(l.id)(
                        () => updateLine(l.id, data as LineChanges),
                        'Línea actualizada.',
                        replaceLine,
                      ).then(close)
                    }
                  />
                ) : here?.kind === 'suspend' ? (
                  <SuspendLineForm
                    key={formKey}
                    line={l}
                    busy={busy}
                    onCancel={() => setEditing(null)}
                    onSubmit={(data) =>
                      void actOn(l.id)(() => suspendLine(l.id, data), 'Línea suspendida.', replaceLine).then(
                        close,
                      )
                    }
                  />
                ) : null
              }
              routes={
                <LineRoutes
                  line={l}
                  busy={busy}
                  locked={editing !== null}
                  stops={stops.data}
                  version={detailVersion}
                  editing={here?.kind === 'route' ? here : null}
                  editorKey={formKey}
                  onEdit={(route) => open({ kind: 'route', lineId: l.id, route })}
                  onCancelEdit={() => setEditing(null)}
                  onSubmitRoute={(route, data) =>
                    void (
                      route
                        ? actOn(l.id)(() => updateRoute(route.id, data), 'Recorrido actualizado.', refresh)
                        : actOn(l.id)(() => createRoute(data as NewRoute), 'Recorrido agregado.', refresh)
                    ).then(close)
                  }
                  onRecalculate={(route) =>
                    void actOn(l.id)(() => recalculateRoute(route.id), 'Trazado calculado.', refresh, (e) => {
                      // Un fallo del proveedor deja el recorrido en FAILED: la fila debe mostrarlo.
                      if (isCode(e, 'ROUTING_FAILED')) setDetailVersion((v) => v + 1);
                      return false;
                    })
                  }
                  onReactivateRoute={(route) =>
                    void actOn(l.id)(() => reactivateRoute(route.id), 'Recorrido reactivado.', refresh)
                  }
                  onDeactivateRoute={(route) =>
                    askConfirm({
                      title: `Desactivar la ${DIRECTION_LABEL[route.direction].toLowerCase()} de la línea ${l.code}`,
                      message: 'No se podrán asignar viajes nuevos a este recorrido. Se puede reactivar.',
                      confirmLabel: 'Desactivar recorrido',
                      onConfirm: () => void deactivateRouteOf(l, route),
                    })
                  }
                  onDeleteRoute={(route) =>
                    askConfirm({
                      title: `Eliminar la ${DIRECTION_LABEL[route.direction].toLowerCase()} de la línea ${l.code}`,
                      message: 'Solo se puede eliminar un recorrido que nunca tuvo viajes.',
                      confirmLabel: 'Eliminar recorrido',
                      onConfirm: () =>
                        void actOn(l.id)(() => deleteRoute(route.id), 'Recorrido eliminado.', refresh),
                    })
                  }
                />
              }
              onToggle={() => setSelected(selected === l.id ? null : l.id)}
              onEdit={() => open({ kind: 'edit', lineId: l.id })}
              onSuspend={() => open({ kind: 'suspend', lineId: l.id })}
              onReactivate={() =>
                void actOn(l.id)(() => reactivateLine(l.id), 'Línea reactivada.', replaceLine)
              }
              onDeactivate={() =>
                askConfirm({
                  title: `Desactivar la línea ${l.code}`,
                  message: 'Dejará de verse para los pasajeros y no recibirá viajes nuevos. Se puede reactivar.',
                  confirmLabel: 'Desactivar línea',
                  onConfirm: () => void deactivate(l),
                })
              }
              onDelete={() =>
                askConfirm({
                  title: `Eliminar la línea ${l.code}`,
                  message: 'Solo se puede eliminar una línea sin recorridos.',
                  confirmLabel: 'Eliminar línea',
                  onConfirm: () =>
                    void actOn(null)(() => deleteLine(l.id), 'Línea eliminada.', () => {
                      setSelected(null);
                      lines.reload();
                    }),
                })
              }
            />
          );
        })
      )}

      <ConfirmDialog
        visible={confirm?.open ?? false}
        title={confirm?.title ?? ''}
        message={confirm?.message}
        confirmLabel={confirm?.confirmLabel ?? 'Confirmar'}
        cancelLabel="Volver"
        destructive
        loading={busy}
        onConfirm={() => confirm?.onConfirm()}
        onCancel={() => askConfirm(null)}
      />
    </View>
  );
}

function LineItem({
  line: l,
  open,
  busy,
  locked,
  notice,
  pinned,
  form,
  routes,
  onToggle,
  onEdit,
  onSuspend,
  onReactivate,
  onDeactivate,
  onDelete,
}: {
  line: AdminLine;
  open: boolean;
  busy: boolean;
  // Hay un formulario abierto en el panel: no se abre otro ni se cambia lo que está editando.
  locked: boolean;
  notice: Notice | null;
  pinned: boolean;
  form: ReactNode;
  routes: ReactNode;
  onToggle: () => void;
  onEdit: () => void;
  onSuspend: () => void;
  onReactivate: () => void;
  onDeactivate: () => void;
  onDelete: () => void;
}) {
  const theme = useTheme();
  const focus = useKeyboardFocusRing();
  const statusLabel = LINE_STATUS[l.status] ?? l.status;
  const actions = lineActions(l.status);
  const disabled = busy || locked;

  return (
    <View style={[styles.row, { borderTopColor: theme.border }]}>
      <Pressable
        role="button"
        accessibilityLabel={`Línea ${l.code}, ${l.name}, ${statusLabel}`}
        aria-expanded={open || pinned}
        aria-disabled={pinned || undefined}
        disabled={pinned}
        onPress={onToggle}
        {...focus.handlers}
        style={[styles.rowHead, focus.ringStyle]}
      >
        <View style={styles.title}>
          <View style={[styles.swatch, { backgroundColor: l.color, borderColor: theme.border }]} />
          <Text style={[Type.bodyStrong, { color: theme.text }]}>{`${l.code} · ${l.name}`}</Text>
        </View>
        <Text style={[Type.caption, { color: theme.text }]}>
          {l.statusReason ? `${statusLabel} · ${l.statusReason}` : statusLabel}
        </Text>
      </Pressable>

      {notice && <NoticeBanner notice={notice} />}
      {form}

      {(open || pinned) && (
        <View style={styles.actions}>
          {routes}
          {!pinned && (
            <>
              {actions.includes('edit') && (
                <Button label="Editar línea" variant="secondary" disabled={disabled} onPress={onEdit} />
              )}
              {actions.includes('suspend') && (
                <Button label="Suspender línea" variant="secondary" disabled={disabled} onPress={onSuspend} />
              )}
              {actions.includes('reactivate') && (
                <Button label="Reactivar línea" variant="secondary" disabled={disabled} onPress={onReactivate} />
              )}
              {actions.includes('deactivate') && (
                <Button label="Desactivar línea" destructive disabled={disabled} onPress={onDeactivate} />
              )}
              {actions.includes('delete') && (
                <Button label="Eliminar línea" destructive disabled={disabled} onPress={onDelete} />
              )}
            </>
          )}
        </View>
      )}
    </View>
  );
}

function LineRoutes({
  line: l,
  busy,
  locked,
  stops,
  version,
  editing,
  editorKey,
  onEdit,
  onCancelEdit,
  onSubmitRoute,
  onRecalculate,
  onReactivateRoute,
  onDeactivateRoute,
  onDeleteRoute,
}: {
  line: AdminLine;
  busy: boolean;
  locked: boolean;
  stops: AdminStop[] | null;
  version: number;
  editing: { route?: LineRoute } | null;
  editorKey: number;
  onEdit: (route?: LineRoute) => void;
  onCancelEdit: () => void;
  onSubmitRoute: (route: LineRoute | undefined, data: NewRoute | RouteChanges) => void;
  onRecalculate: (route: LineRoute) => void;
  onReactivateRoute: (route: LineRoute) => void;
  onDeactivateRoute: (route: LineRoute) => void;
  onDeleteRoute: (route: LineRoute) => void;
}) {
  const theme = useTheme();
  const load = useCallback(() => getAdminLine(l.id), [l.id]);
  // version sube tras cada cambio para volver a pedir el detalle.
  const detail = useReloadable(load, version);
  const disabled = busy || locked;

  if (detail.data === null) {
    return (
      <Text style={[Type.body, { color: theme.text }]}>{detail.error ?? 'Cargando recorridos…'}</Text>
    );
  }
  const routes = DIRECTIONS.flatMap((d) => detail.data?.routes.filter((r) => r.direction === d) ?? []);
  const freeDirections = DIRECTIONS.filter((d) => !routes.some((r) => r.direction === d));

  return (
    <View style={styles.routes}>
      {detail.error && (
        <Banner
          variant="error"
          icon={BANNER_ICONS.error}
          title={`No se pudieron actualizar los recorridos: ${detail.error}`}
        />
      )}
      {routes.length === 0 && <Text style={[Type.caption, { color: theme.text }]}>Sin recorridos.</Text>}
      {routes.map((r) => {
        const name = DIRECTION_LABEL[r.direction];
        const lower = name.toLowerCase();
        const ordered = r.stops.slice().sort((a, b) => a.stopOrder - b.stopOrder);
        const first = ordered[0]?.stop?.name;
        const last = ordered[ordered.length - 1]?.stop?.name;
        const actions = routeActions(r.isActive, r.geometryStatus);
        return (
          <View key={r.id} style={[styles.route, { borderColor: theme.border }]}>
            <Text style={[Type.bodyStrong, { color: theme.text }]}>
              {`${name} · ${r.isActive ? 'activo' : 'desactivado'} · ${GEOMETRY_LABEL[r.geometryStatus]}`}
            </Text>
            <Text style={[Type.caption, { color: theme.text }]}>
              {first && last
                ? `${ordered.length} paraderos, de ${first} a ${last}`
                : `${ordered.length} paraderos`}
            </Text>
            <Text style={[Type.caption, { color: theme.text }]}>{scheduleSummary(r.schedules)}</Text>
            {editing === null && (
              <View style={styles.inline}>
                {actions.includes('edit') && (
                  <Button
                    label={`Editar ${lower}`}
                    variant="secondary"
                    fullWidth={false}
                    disabled={disabled}
                    onPress={() => onEdit(r)}
                  />
                )}
                {actions.includes('recalculate') && (
                  <Button
                    label={`Recalcular trazado de ${lower}`}
                    variant="secondary"
                    fullWidth={false}
                    disabled={disabled}
                    onPress={() => onRecalculate(r)}
                  />
                )}
                {actions.includes('reactivate') && (
                  <Button
                    label={`Reactivar ${lower}`}
                    variant="secondary"
                    fullWidth={false}
                    disabled={disabled}
                    onPress={() => onReactivateRoute(r)}
                  />
                )}
                {actions.includes('deactivate') && (
                  <Button
                    label={`Desactivar ${lower}`}
                    variant="secondary"
                    fullWidth={false}
                    disabled={disabled}
                    onPress={() => onDeactivateRoute(r)}
                  />
                )}
                {actions.includes('delete') && (
                  <Button
                    label={`Eliminar ${lower}`}
                    variant="secondary"
                    fullWidth={false}
                    disabled={disabled}
                    onPress={() => onDeleteRoute(r)}
                  />
                )}
              </View>
            )}
          </View>
        );
      })}

      {editing && stops === null && (
        <Text style={[Type.body, { color: theme.text }]}>Cargando paraderos…</Text>
      )}
      {editing && stops !== null && (
        <RouteEditor
          key={editorKey}
          lineId={l.id}
          lineCode={l.code}
          route={editing.route}
          freeDirections={freeDirections}
          stops={stops}
          busy={busy}
          onCancel={onCancelEdit}
          onSubmit={(data) => onSubmitRoute(editing.route, data)}
        />
      )}
      {editing === null && freeDirections.length > 0 && l.status !== 'INACTIVE' && (
        <Button
          label="Agregar recorrido"
          variant="secondary"
          disabled={disabled}
          onPress={() => onEdit(undefined)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: Spacing.three },
  row: { borderTopWidth: Border.thin, paddingTop: Spacing.two, gap: Spacing.two },
  rowHead: {
    gap: Spacing.one,
    minHeight: Touch.min,
    justifyContent: 'center',
    borderRadius: Radius.sm,
  },
  title: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  swatch: { width: 16, height: 16, borderRadius: Radius.sm, borderWidth: Border.thin },
  actions: { gap: Spacing.two },
  routes: { gap: Spacing.two },
  route: {
    gap: Spacing.one,
    borderWidth: Border.thin,
    borderRadius: Radius.lg,
    padding: Spacing.two,
  },
  inline: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: Spacing.one },
});
