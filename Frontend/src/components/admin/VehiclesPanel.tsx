import { Plus } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Banner, BANNER_ICONS, Button, ConfirmDialog, TextField } from '@/components/ui';
import { Border, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  changeVehicleStatus,
  createVehicle,
  listVehicles,
  regenerateLinkCode,
  updateVehicle,
  type NewVehicle,
  type VehicleChanges,
  type VehicleRow,
} from '@/services/admin';
import { ApiError } from '@/services/api';

type Notice = { kind: 'success' | 'error'; text: string };
type Confirm = { title: string; message?: string; confirmLabel: string; onConfirm: () => void };
type FormState = { mode: 'create' } | { mode: 'edit'; vehicle: VehicleRow } | null;
type StatusTarget = 'MAINTENANCE' | 'OPERATIONAL';
type StatusFormState = { vehicle: VehicleRow; target: StatusTarget } | null;

const STATUS_LABEL: Record<string, string> = {
  OPERATIONAL: 'Operativo',
  OPERATIONAL_WITH_OBSERVATIONS: 'Operativo con observaciones',
  MAINTENANCE: 'En mantenimiento',
  OUT_OF_SERVICE: 'Fuera de servicio',
};

const errText = (e: unknown) =>
  e instanceof ApiError ? e.message : 'Ocurrió un error inesperado. Inténtalo de nuevo.';

export default function VehiclesPanel() {
  const theme = useTheme();
  const [vehicles, setVehicles] = useState<VehicleRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [form, setForm] = useState<FormState>(null);
  const [statusForm, setStatusForm] = useState<StatusFormState>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      const page = await listVehicles();
      setVehicles(page.items);
      setLoadError(null);
    } catch (e) {
      setLoadError(errText(e));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Ejecuta una acción del backend, recarga la lista y avisa el resultado.
  const run = async (action: () => Promise<unknown>, success: string): Promise<boolean> => {
    setBusy(true);
    setNotice(null);
    try {
      await action();
      await reload();
      setNotice({ kind: 'success', text: success });
      return true;
    } catch (e) {
      setNotice({ kind: 'error', text: errText(e) });
      return false;
    } finally {
      setBusy(false);
    }
  };

  // Con turnos programados el backend responde 409 y pide confirmar la cancelación en cascada.
  const setEnabled = async (v: VehicleRow, enable: boolean, force = false) => {
    setConfirm(null);
    setBusy(true);
    setNotice(null);
    try {
      await updateVehicle(v.id, { isEnabled: enable }, force);
      await reload();
      setNotice({
        kind: 'success',
        text: `${v.identifier} quedó ${enable ? 'habilitado' : 'deshabilitado'}.`,
      });
    } catch (e) {
      if (!force && e instanceof ApiError && e.code === 'SHIFTS_IN_PROGRESS') {
        setConfirm({
          title: 'Turnos programados',
          message: `${e.message} Si continúas, esos turnos se cancelarán.`,
          confirmLabel: 'Cancelar turnos y deshabilitar',
          onConfirm: () => void setEnabled(v, enable, true),
        });
      } else {
        setNotice({ kind: 'error', text: errText(e) });
      }
    } finally {
      setBusy(false);
    }
  };

  const submitCreate = async (data: NewVehicle) => {
    const ok = await run(() => createVehicle(data), `Vehículo ${data.identifier} creado.`);
    if (ok) setForm(null);
  };

  const submitEdit = async (id: number, changes: VehicleChanges) => {
    const ok = await run(() => updateVehicle(id, changes), 'Datos actualizados.');
    if (ok) setForm(null);
  };

  const submitStatus = async (reason: string) => {
    if (!statusForm) return;
    const { vehicle, target } = statusForm;
    const ok = await run(
      () => changeVehicleStatus(vehicle.id, target, reason),
      `${vehicle.identifier} quedó ${target === 'MAINTENANCE' ? 'en mantenimiento' : 'operativo'}.`,
    );
    if (ok) setStatusForm(null);
  };

  const editing = form !== null || statusForm !== null;

  return (
    <View style={styles.wrapper}>
      {notice && (
        <Banner
          variant={notice.kind}
          icon={notice.kind === 'error' ? BANNER_ICONS.error : BANNER_ICONS.success}
          title={notice.text}
        />
      )}
      {loadError && (
        <Banner
          variant="error"
          icon={BANNER_ICONS.error}
          title="No se pudo cargar"
          message={loadError}
        />
      )}

      {form && (
        <VehicleForm
          key={form.mode === 'edit' ? form.vehicle.id : 'new'}
          vehicle={form.mode === 'edit' ? form.vehicle : undefined}
          busy={busy}
          onCancel={() => setForm(null)}
          onCreate={(data) => void submitCreate(data)}
          onEdit={(id, changes) => void submitEdit(id, changes)}
        />
      )}
      {statusForm && (
        <StatusForm
          key={`${statusForm.vehicle.id}-${statusForm.target}`}
          vehicle={statusForm.vehicle}
          target={statusForm.target}
          busy={busy}
          onCancel={() => setStatusForm(null)}
          onSubmit={(reason) => void submitStatus(reason)}
        />
      )}
      {!editing && (
        <Button
          label="Nuevo vehículo"
          icon={Plus}
          variant="secondary"
          onPress={() => {
            setNotice(null);
            setForm({ mode: 'create' });
          }}
        />
      )}

      {!vehicles ? (
        loadError ? null : <Text style={[Type.body, { color: theme.text }]}>Cargando…</Text>
      ) : vehicles.length === 0 ? (
        <Text style={[Type.body, { color: theme.text }]}>No hay vehículos registrados.</Text>
      ) : (
        vehicles.map((v) => {
          const open = selected === v.id;
          const toMaintenance =
            v.status === 'OPERATIONAL' || v.status === 'OPERATIONAL_WITH_OBSERVATIONS';
          return (
            <View key={v.id} style={[styles.row, { borderTopColor: theme.border }]}>
              <Pressable
                role="button"
                accessibilityLabel={`${v.identifier} ${v.licensePlate}`}
                accessibilityState={{ expanded: open }}
                onPress={() => setSelected(open ? null : v.id)}
                style={styles.rowHead}
              >
                <Text style={[Type.bodyStrong, { color: theme.text }]}>
                  {`${v.identifier} · ${v.licensePlate}`}
                </Text>
                <Text style={[Type.caption, { color: theme.text }]}>
                  {`${STATUS_LABEL[v.status] ?? v.status} · Capacidad ${v.capacity} pasajeros${
                    v.isEnabled ? '' : ' · Deshabilitado'
                  }`}
                </Text>
              </Pressable>

              {open && (
                <View style={styles.actions}>
                  <Text style={[Type.caption, { color: theme.text }]}>
                    {`Código de vínculo ${v.linkCode}`}
                  </Text>
                  <Button
                    label="Editar datos"
                    variant="secondary"
                    disabled={busy}
                    onPress={() => {
                      setNotice(null);
                      setStatusForm(null);
                      setForm({ mode: 'edit', vehicle: v });
                    }}
                  />
                  <Button
                    label={toMaintenance ? 'Poner en mantenimiento' : 'Devolver a operativo'}
                    variant="secondary"
                    disabled={busy}
                    onPress={() => {
                      setNotice(null);
                      setForm(null);
                      setStatusForm({
                        vehicle: v,
                        target: toMaintenance ? 'MAINTENANCE' : 'OPERATIONAL',
                      });
                    }}
                  />
                  <Button
                    label="Regenerar código de vínculo"
                    variant="secondary"
                    disabled={busy}
                    onPress={() =>
                      setConfirm({
                        title: `Regenerar código de ${v.identifier}`,
                        message:
                          'El código y los QR impresos con el valor anterior dejarán de funcionar.',
                        confirmLabel: 'Regenerar',
                        onConfirm: () => {
                          setConfirm(null);
                          void run(
                            () => regenerateLinkCode(v.id),
                            `Código de ${v.identifier} regenerado.`,
                          );
                        },
                      })
                    }
                  />
                  {v.isEnabled ? (
                    <Button
                      label="Deshabilitar vehículo"
                      destructive
                      disabled={busy}
                      onPress={() =>
                        setConfirm({
                          title: `Deshabilitar ${v.identifier}`,
                          message: 'No podrá usarse en nuevas asignaciones.',
                          confirmLabel: 'Deshabilitar',
                          onConfirm: () => void setEnabled(v, false),
                        })
                      }
                    />
                  ) : (
                    <Button
                      label="Habilitar vehículo"
                      disabled={busy}
                      onPress={() => void setEnabled(v, true)}
                    />
                  )}
                </View>
              )}
            </View>
          );
        })
      )}

      <ConfirmDialog
        visible={confirm !== null}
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

function VehicleForm({
  vehicle,
  busy,
  onCancel,
  onCreate,
  onEdit,
}: {
  vehicle?: VehicleRow;
  busy: boolean;
  onCancel: () => void;
  onCreate: (data: NewVehicle) => void;
  onEdit: (id: number, changes: VehicleChanges) => void;
}) {
  const theme = useTheme();
  const isEdit = vehicle !== undefined;
  const [identifier, setIdentifier] = useState(vehicle?.identifier ?? '');
  const [plate, setPlate] = useState(vehicle?.licensePlate ?? '');
  const [capacity, setCapacity] = useState(vehicle ? String(vehicle.capacity) : '');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = () => {
    const id = identifier.trim();
    const lp = plate.trim().toUpperCase();
    const cap = Number(capacity.trim());

    const next: Record<string, string> = {};
    if (id.length < 1 || id.length > 20) next.identifier = 'El identificador debe tener entre 1 y 20 caracteres.';
    if (lp.length < 4 || lp.length > 12) next.plate = 'La patente debe tener entre 4 y 12 caracteres.';
    if (!capacity.trim() || !Number.isInteger(cap) || cap < 1 || cap > 200) {
      next.capacity = 'La capacidad debe ser un número entero entre 1 y 200.';
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    if (!vehicle) {
      onCreate({ identifier: id, licensePlate: lp, capacity: cap });
      return;
    }

    // Solo se envía lo que cambió.
    const changes: VehicleChanges = {};
    if (id !== vehicle.identifier) changes.identifier = id;
    if (lp !== vehicle.licensePlate) changes.licensePlate = lp;
    if (cap !== vehicle.capacity) changes.capacity = cap;
    if (Object.keys(changes).length === 0) {
      setErrors({ form: 'No hay cambios que guardar.' });
      return;
    }
    onEdit(vehicle.id, changes);
  };

  return (
    <View style={[styles.form, { borderColor: theme.border }]}>
      <Text role="heading" style={[Type.heading, { color: theme.text }]}>
        {isEdit ? 'Editar vehículo' : 'Nuevo vehículo'}
      </Text>
      <TextField
        label="Identificador"
        help="Por ejemplo V11."
        required
        value={identifier}
        onChangeText={setIdentifier}
        error={errors.identifier}
        autoCapitalize="characters"
        autoCorrect={false}
      />
      <TextField
        label="Patente"
        required
        value={plate}
        onChangeText={setPlate}
        error={errors.plate}
        autoCapitalize="characters"
        autoCorrect={false}
      />
      <TextField
        label="Capacidad"
        help="Número de pasajeros."
        required
        value={capacity}
        onChangeText={setCapacity}
        error={errors.capacity}
        keyboardType="number-pad"
      />
      {errors.form ? <Banner variant="error" icon={BANNER_ICONS.error} title={errors.form} /> : null}
      <Button
        label={isEdit ? 'Guardar cambios' : 'Crear vehículo'}
        loading={busy}
        loadingLabel="Guardando…"
        onPress={submit}
      />
      <Button label="Cancelar" variant="secondary" disabled={busy} onPress={onCancel} />
    </View>
  );
}

function StatusForm({
  vehicle,
  target,
  busy,
  onCancel,
  onSubmit,
}: {
  vehicle: VehicleRow;
  target: StatusTarget;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (reason: string) => void;
}) {
  const theme = useTheme();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | undefined>();

  const submit = () => {
    const r = reason.trim();
    if (!r) {
      setError('Escribe el motivo del cambio.');
      return;
    }
    onSubmit(r);
  };

  return (
    <View style={[styles.form, { borderColor: theme.border }]}>
      <Text role="heading" style={[Type.heading, { color: theme.text }]}>
        {target === 'MAINTENANCE'
          ? `Poner ${vehicle.identifier} en mantenimiento`
          : `Devolver ${vehicle.identifier} a operativo`}
      </Text>
      <TextField
        label="Motivo"
        help="Queda registrado con la fecha y el responsable."
        required
        value={reason}
        onChangeText={setReason}
        error={error}
        multiline
      />
      <Button
        label="Guardar cambio de estado"
        loading={busy}
        loadingLabel="Guardando…"
        onPress={submit}
      />
      <Button label="Cancelar" variant="secondary" disabled={busy} onPress={onCancel} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: Spacing.three },
  row: { borderTopWidth: Border.thin, paddingTop: Spacing.two, gap: Spacing.two },
  rowHead: { gap: Spacing.one, minHeight: Touch.min, justifyContent: 'center' },
  actions: { gap: Spacing.two },
  form: {
    gap: Spacing.three,
    borderWidth: Border.thin,
    borderRadius: Radius.lg,
    padding: Spacing.three,
  },
});