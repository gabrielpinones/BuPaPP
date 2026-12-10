import { Plus } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Banner, BANNER_ICONS, Button, ConfirmDialog } from '@/components/ui';
import { Border, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';
import {
  createLine,
  deactivateLine,
  deleteLine,
  reactivateLine,
  suspendLine,
  updateLine,
  type AdminLine,
  type LineChanges,
  type LineStatusRecord,
  type NewLine,
} from '@/services/admin/network';
import { ApiError } from '@/services/api';

import { Empty } from './async';
import { LINE_STATUS } from './labels';
import { LineForm } from './LineForm';
import { lineActions } from './networkRules';
import { SuspendLineForm } from './SuspendLineForm';
import { usePanelAction, type Notice, type Reloadable } from './use-panel-action';

// Un solo formulario abierto a la vez: el de alta va arriba y los demás dentro de su fila.
type Editing = { kind: 'create' } | { kind: 'edit'; lineId: number } | { kind: 'suspend'; lineId: number } | null;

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

export function NetworkLines({ lines }: { lines: Reloadable<AdminLine[]> }) {
  const theme = useTheme();
  const { notice, busy, confirm, askConfirm, run, setNotice } = usePanelAction();
  const [editing, setEditing] = useState<Editing>(null);
  const [formKey, setFormKey] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  // Línea donde ocurrió la última acción: su aviso se muestra en la fila y no arriba.
  const [noticeLine, setNoticeLine] = useState<number | null>(null);

  const replaceLine = (record: LineStatusRecord & Partial<AdminLine>) => {
    lines.update((items) => items.map((l) => (l.id === record.id ? { ...l, ...record } : l)));
  };
  const refresh = () => lines.reload();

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
          message: 'Si la desactivas, esos viajes se cancelarán y se avisará a sus conductores.',
          confirmLabel: 'Desactivar y cancelar viajes',
          onConfirm: () => void deactivate(line, true),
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
});
