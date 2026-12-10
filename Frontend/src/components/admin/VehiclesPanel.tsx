import { Plus } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  Banner,
  BANNER_ICONS,
  Button,
  ConfirmDialog,
  ListFooter,
  TextField,
} from '@/components/ui';
import { Border, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';
import type { VehicleRow } from '@/services/admin';
import {
  createVehicle,
  regenerateLinkCode,
  setVehicleEnabled,
  setVehicleStatus,
  updateVehicle,
  type NewVehicle,
  type VehicleChanges,
} from '@/services/admin/vehicles';
import { api, ApiError, qs, type Paged } from '@/services/api';

import { Empty, PagedFooter } from './async';
import { VEHICLE_STATUS } from './labels';
import type { SectionBodyProps } from './SectionBodies';
import { usePagedList } from './use-paged-list';
import { VehicleForm } from './VehicleForm';
import { VehicleQrCard } from './VehicleQrCard';
import { statusActions, type StatusAction } from './vehicleRules';
import { VehicleStatusHistory } from './VehicleStatusHistory';

type Notice = { kind: 'success' | 'error'; text: string };
type Confirm = { title: string; message?: string; confirmLabel: string; onConfirm: () => void };
// El contenido se conserva al cerrar para que el diálogo no quede vacío durante su animación.
type ConfirmState = (Confirm & { open: boolean }) | null;
type FormState = { mode: 'create' } | { mode: 'edit'; vehicle: VehicleRow } | null;

const PAGE_SIZE = 20;
const fetchVehicles = (page: number) =>
  api.get<Paged<VehicleRow>>(`/admin/vehicles${qs({ page, pageSize: PAGE_SIZE })}`);

const errText = (e: unknown) =>
  e instanceof ApiError ? e.message : 'Ocurrió un error inesperado. Inténtalo de nuevo.';

const STATUS_ACTION_LABEL: Record<StatusAction, string> = {
  MAINTENANCE: 'Poner en mantenimiento',
  OPERATIONAL: 'Devolver a operativo',
};

export default function VehiclesPanel({ onChanged }: SectionBodyProps) {
  const theme = useTheme();
  const {
    items: vehicles,
    total,
    loading,
    loadingMore,
    error,
    loadMore,
    reload,
    retry,
    replaceItem,
    hasMore,
  } = usePagedList(fetchVehicles);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [form, setForm] = useState<FormState>(null);
  const [formKey, setFormKey] = useState(0);
  const [confirm, setConfirmState] = useState<ConfirmState>(null);
  const setConfirm = (next: Confirm | null) =>
    setConfirmState((prev) => (next ? { ...next, open: true } : prev && { ...prev, open: false }));
  const [busy, setBusy] = useState(false);
  // Un doble toque antes del render no debe lanzar la misma acción dos veces.
  const busyRef = useRef(false);

  const begin = () => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    setNotice(null);
    return true;
  };
  const end = () => {
    busyRef.current = false;
    setBusy(false);
  };

  // La fila se reemplaza con la respuesta del backend; solo el alta recarga la lista y el resumen.
  const run = async (
    action: () => Promise<VehicleRow>,
    success: string,
    { created = false } = {},
  ): Promise<boolean> => {
    if (!begin()) return false;
    try {
      const row = await action();
      if (created) {
        await reload();
        onChanged();
      } else {
        replaceItem((item) => item.id === row.id, row);
      }
      setNotice({ kind: 'success', text: success });
      return true;
    } catch (e) {
      setNotice({ kind: 'error', text: errText(e) });
      return false;
    } finally {
      end();
    }
  };

  const openForm = (next: FormState) => {
    setNotice(null);
    // Reabrir el mismo vehículo tras guardar debe partir de los datos recargados.
    setFormKey((k) => k + 1);
    setForm(next);
  };

  const submit = async (data: NewVehicle | VehicleChanges) => {
    const ok =
      form?.mode === 'edit'
        ? await run(() => updateVehicle(form.vehicle.id, data), 'Datos del vehículo actualizados.')
        : await run(() => createVehicle(data as NewVehicle), 'Vehículo creado.', { created: true });
    if (ok) setForm(null);
  };

  // Con turnos programados el backend responde 409 y pide confirmar la cancelación en cascada;
  // con un turno en curso (ACTIVE_SHIFT) no hay forma de forzarlo.
  const disable = async (v: VehicleRow, force = false) => {
    setConfirm(null);
    if (!begin()) return;
    try {
      replaceItem((item) => item.id === v.id, await setVehicleEnabled(v.id, false, force));
      setNotice({ kind: 'success', text: `${v.identifier} quedó deshabilitado.` });
    } catch (e) {
      if (!force && e instanceof ApiError && e.code === 'SHIFTS_IN_PROGRESS') {
        setConfirm({
          title: 'Turnos programados',
          message: `${v.identifier} tiene turnos programados. Si continúas, se cancelarán y se avisará a sus conductores.`,
          confirmLabel: 'Cancelar turnos y deshabilitar',
          onConfirm: () => void disable(v, true),
        });
      } else {
        setNotice({ kind: 'error', text: errText(e) });
      }
    } finally {
      end();
    }
  };

  return (
    <View style={styles.wrapper}>
      {notice && (
        <Banner
          variant={notice.kind}
          icon={notice.kind === 'error' ? BANNER_ICONS.error : BANNER_ICONS.success}
          title={notice.text}
        />
      )}

      {form ? (
        <VehicleForm
          key={formKey}
          vehicle={form.mode === 'edit' ? form.vehicle : undefined}
          busy={busy}
          onCancel={() => setForm(null)}
          onSubmit={(data) => void submit(data)}
        />
      ) : (
        <Button
          label="Agregar vehículo"
          icon={Plus}
          variant="secondary"
          disabled={busy}
          onPress={() => openForm({ mode: 'create' })}
        />
      )}

      {loading ? (
        <Text style={[Type.body, { color: theme.text }]}>Cargando…</Text>
      ) : vehicles.length === 0 && error ? (
        <ListFooter
          loading={false}
          loadingLabel="Cargando más"
          error={{ title: 'No se pudo cargar', message: error }}
          onRetry={() => void reload()}
        />
      ) : vehicles.length === 0 ? (
        <Empty text="No hay vehículos registrados." />
      ) : (
        <>
          {vehicles.map((v) => (
            <VehicleItem
              key={v.id}
              vehicle={v}
              open={selected === v.id}
              busy={busy}
              onToggle={() => setSelected(selected === v.id ? null : v.id)}
              onEdit={() => openForm({ mode: 'edit', vehicle: v })}
              onChangeStatus={(status, reason) =>
                run(
                  () => setVehicleStatus(v.id, status, reason),
                  `${v.identifier} quedó ${VEHICLE_STATUS[status].toLowerCase()}.`,
                )
              }
              onDisable={() =>
                setConfirm({
                  title: `Deshabilitar ${v.identifier}`,
                  message: 'No se le podrán asignar turnos mientras esté deshabilitado.',
                  confirmLabel: 'Deshabilitar',
                  onConfirm: () => void disable(v),
                })
              }
              onEnable={() =>
                void run(() => setVehicleEnabled(v.id, true), `${v.identifier} quedó habilitado.`)
              }
              onRegenerate={() =>
                void run(() => regenerateLinkCode(v.id), `Nuevo código para ${v.identifier}.`)
              }
            />
          ))}
          <PagedFooter
            count={vehicles.length}
            total={total}
            hasMore={hasMore}
            loadingMore={loadingMore}
            error={error}
            onLoadMore={() => void loadMore()}
            onRetry={() => void retry()}
          />
        </>
      )}

      <ConfirmDialog
        visible={confirm?.open ?? false}
        title={confirm?.title ?? ''}
        message={confirm?.message}
        confirmLabel={confirm?.confirmLabel ?? 'Confirmar'}
        destructive
        loading={busy}
        onConfirm={() => confirm?.onConfirm()}
        onCancel={() => setConfirm(null)}
      />
    </View>
  );
}

function VehicleItem({
  vehicle: v,
  open,
  busy,
  onToggle,
  onEdit,
  onChangeStatus,
  onDisable,
  onEnable,
  onRegenerate,
}: {
  vehicle: VehicleRow;
  open: boolean;
  busy: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onChangeStatus: (status: StatusAction, reason?: string) => Promise<boolean>;
  onDisable: () => void;
  onEnable: () => void;
  onRegenerate: () => void;
}) {
  const theme = useTheme();
  const focus = useKeyboardFocusRing();
  const [statusDraft, setStatusDraft] = useState<StatusAction | null>(null);
  const [reason, setReason] = useState('');
  const [showQr, setShowQr] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const status = VEHICLE_STATUS[v.status] ?? v.status;
  const summary = `${status} · Capacidad ${v.capacity} pasajeros${v.isEnabled ? '' : ' · Deshabilitado'}`;

  // Si otro admin ya cambió el estado, el borrador deja de ser una acción válida.
  const draft = statusDraft && statusActions(v.status).includes(statusDraft) ? statusDraft : null;

  const confirmStatus = async () => {
    if (!draft) return;
    const ok = await onChangeStatus(draft, reason.trim() || undefined);
    if (ok) {
      setStatusDraft(null);
      setReason('');
    }
  };

  return (
    <View style={[styles.row, { borderTopColor: theme.border }]}>
      <Pressable
        role="button"
        accessibilityLabel={`${v.identifier}, patente ${v.licensePlate}, ${summary}`}
        aria-expanded={open}
        onPress={onToggle}
        {...focus.handlers}
        style={[styles.rowHead, focus.ringStyle]}
      >
        <Text style={[Type.bodyStrong, { color: theme.text }]}>
          {`${v.identifier} · ${v.licensePlate}`}
        </Text>
        <Text style={[Type.caption, { color: theme.text }]}>{summary}</Text>
        <Text style={[Type.caption, { color: theme.text }]}>{`Código de vínculo ${v.linkCode}`}</Text>
      </Pressable>

      {open && (
        <View style={styles.actions}>
          <Button label="Editar datos" variant="secondary" disabled={busy} onPress={onEdit} />

          {draft ? (
            <View style={[styles.form, { borderColor: theme.border }]}>
              <TextField
                label="Motivo (opcional)"
                help="Queda en el historial del vehículo."
                multiline
                maxLength={1000}
                value={reason}
                onChangeText={setReason}
                editable={!busy}
              />
              <Button
                label={STATUS_ACTION_LABEL[draft]}
                disabled={busy}
                onPress={() => void confirmStatus()}
              />
              <Button
                label="Cancelar"
                variant="secondary"
                disabled={busy}
                onPress={() => {
                  setStatusDraft(null);
                  setReason('');
                }}
              />
            </View>
          ) : (
            statusActions(v.status).map((action) => (
              <Button
                key={action}
                label={STATUS_ACTION_LABEL[action]}
                variant="secondary"
                disabled={busy}
                onPress={() => setStatusDraft(action)}
              />
            ))
          )}

          <Button
            label={showQr ? 'Ocultar QR' : 'Ver QR y código'}
            variant="secondary"
            onPress={() => setShowQr((s) => !s)}
          />
          {showQr && (
            <VehicleQrCard
              linkCode={v.linkCode}
              identifier={v.identifier}
              busy={busy}
              onRegenerate={onRegenerate}
            />
          )}

          <Button
            label={showHistory ? 'Ocultar historial' : 'Ver historial de estados'}
            variant="secondary"
            onPress={() => setShowHistory((s) => !s)}
          />
          {/* La key con el estado recarga el historial tras un cambio hecho desde esta fila. */}
          {showHistory && <VehicleStatusHistory key={`${v.id}-${v.status}`} vehicleId={v.id} />}

          {v.isEnabled ? (
            <Button label="Deshabilitar vehículo" destructive disabled={busy} onPress={onDisable} />
          ) : (
            <Button label="Habilitar vehículo" disabled={busy} onPress={onEnable} />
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
  actions: { gap: Spacing.two },
  form: {
    gap: Spacing.two,
    borderWidth: Border.thin,
    borderRadius: Radius.lg,
    padding: Spacing.three,
  },
});
