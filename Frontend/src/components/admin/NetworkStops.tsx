import { MapPinPlus } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Banner, BANNER_ICONS, Button, ConfirmDialog } from '@/components/ui';
import { Border, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';
import {
  createStop,
  deleteStop,
  updateStop,
  type AdminStop,
  type NewStop,
  type StopChanges,
} from '@/services/admin/network';

import { Empty } from './async';
import { StopForm } from './StopForm';
import { usePanelAction, type Notice, type Reloadable } from './use-panel-action';

// Un solo formulario abierto a la vez: el de alta va arriba y el de edición dentro de su fila.
type FormState = { mode: 'create' } | { mode: 'edit'; stop: AdminStop } | null;

function NoticeBanner({ notice }: { notice: Notice }) {
  return (
    <Banner
      variant={notice.kind}
      icon={notice.kind === 'error' ? BANNER_ICONS.error : BANNER_ICONS.success}
      title={notice.text}
    />
  );
}

export function NetworkStops({ stops }: { stops: Reloadable<AdminStop[]> }) {
  const theme = useTheme();
  const { notice, busy, confirm, askConfirm, run, setNotice } = usePanelAction();
  const [form, setForm] = useState<FormState>(null);
  const [formKey, setFormKey] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  // Paradero de la última acción: su aviso se muestra en la fila y no arriba.
  const [noticeStop, setNoticeStop] = useState<number | null>(null);
  const actOn = (stopId: number | null) => {
    setNoticeStop(stopId);
    return run;
  };

  const replace = (next: AdminStop) =>
    stops.update((items) => items.map((s) => (s.id === next.id ? next : s)));

  const openForm = (next: FormState) => {
    setNotice(null);
    setNoticeStop(next?.mode === 'edit' ? next.stop.id : null);
    setFormKey((k) => k + 1);
    setForm(next);
  };

  const submit = async (data: NewStop | StopChanges) => {
    const ok =
      form?.mode === 'edit'
        ? await actOn(form.stop.id)(() => updateStop(form.stop.id, data), 'Paradero actualizado.', replace)
        : await actOn(null)(() => createStop(data as NewStop), 'Paradero creado.', () => stops.reload());
    if (ok) setForm(null);
  };

  const setActive = (s: AdminStop, isActive: boolean) =>
    actOn(s.id)(
      () => updateStop(s.id, { isActive }),
      isActive ? 'Paradero reactivado.' : 'Paradero desactivado.',
      replace,
    );

  const remove = (s: AdminStop) =>
    askConfirm({
      title: `Eliminar paradero ${s.code}`,
      message: 'Solo se puede eliminar un paradero que nunca se usó en un recorrido.',
      confirmLabel: 'Eliminar paradero',
      onConfirm: () =>
        void actOn(null)(() => deleteStop(s.id), 'Paradero eliminado.', () => {
          setSelected(null);
          stops.reload();
        }),
    });

  return (
    <View style={styles.wrapper}>
      {notice && noticeStop === null && <NoticeBanner notice={notice} />}
      {stops.data !== null && stops.error && (
        <Banner variant="error" icon={BANNER_ICONS.error} title={`No se pudo actualizar la lista: ${stops.error}`} />
      )}

      {form?.mode === 'create' ? (
        <StopForm
          key={formKey}
          busy={busy}
          onCancel={() => setForm(null)}
          onSubmit={(data) => void submit(data)}
        />
      ) : (
        <Button
          label="Crear paradero"
          icon={MapPinPlus}
          variant="secondary"
          disabled={busy || form !== null}
          onPress={() => openForm({ mode: 'create' })}
        />
      )}

      {stops.data === null ? (
        <Text style={[Type.body, { color: theme.text }]}>
          {stops.error ?? 'Cargando paraderos…'}
        </Text>
      ) : stops.data.length === 0 ? (
        <Empty text="No hay paraderos registrados." />
      ) : (
        stops.data.map((s) => (
          <StopItem
            key={s.id}
            stop={s}
            open={selected === s.id}
            busy={busy}
            locked={form !== null}
            notice={notice && noticeStop === s.id ? notice : null}
            form={
              form?.mode === 'edit' && form.stop.id === s.id ? (
                <StopForm
                  key={formKey}
                  stop={s}
                  busy={busy}
                  onCancel={() => setForm(null)}
                  onSubmit={(data) => void submit(data)}
                />
              ) : null
            }
            onToggle={() => setSelected(selected === s.id ? null : s.id)}
            onEdit={() => openForm({ mode: 'edit', stop: s })}
            onSetActive={(isActive) => void setActive(s, isActive)}
            onDelete={() => remove(s)}
          />
        ))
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

function StopItem({
  stop: s,
  open,
  busy,
  locked,
  notice,
  form,
  onToggle,
  onEdit,
  onSetActive,
  onDelete,
}: {
  stop: AdminStop;
  open: boolean;
  busy: boolean;
  // Hay un formulario abierto en el panel: no se abre otro.
  locked: boolean;
  notice: Notice | null;
  form: ReactNode;
  onToggle: () => void;
  onEdit: () => void;
  onSetActive: (isActive: boolean) => void;
  onDelete: () => void;
}) {
  const theme = useTheme();
  const focus = useKeyboardFocusRing();
  const state = s.isActive ? 'Activo' : 'Desactivado';
  const coords = `${s.latitude.toFixed(5)}, ${s.longitude.toFixed(5)}`;
  const disabled = busy || locked;
  // Con el formulario abierto en esta fila, colapsarla perdería lo escrito.
  const pinned = form !== null;

  return (
    <View style={[styles.row, { borderTopColor: theme.border }]}>
      <Pressable
        role="button"
        accessibilityLabel={`Paradero ${s.code}, ${s.name}, ${state}`}
        aria-expanded={open || pinned}
        aria-disabled={pinned || undefined}
        disabled={pinned}
        onPress={onToggle}
        {...focus.handlers}
        style={[styles.rowHead, focus.ringStyle]}
      >
        <Text style={[Type.bodyStrong, { color: theme.text }]}>{`${s.code} · ${s.name}`}</Text>
        <Text style={[Type.caption, { color: theme.text }]}>{`${coords} · ${state}`}</Text>
      </Pressable>
      {notice && <NoticeBanner notice={notice} />}
      {form}
      {open && !pinned && (
        <View style={styles.actions}>
          <Button label="Editar paradero" variant="secondary" disabled={disabled} onPress={onEdit} />
          {s.isActive ? (
            <Button
              label="Desactivar paradero"
              variant="secondary"
              disabled={disabled}
              onPress={() => onSetActive(false)}
            />
          ) : (
            <Button
              label="Reactivar paradero"
              variant="secondary"
              disabled={disabled}
              onPress={() => onSetActive(true)}
            />
          )}
          <Button label="Eliminar paradero" destructive disabled={disabled} onPress={onDelete} />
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
  actions: { gap: Spacing.two },
});
