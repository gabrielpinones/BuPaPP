import { CalendarPlus } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ChoiceChip } from '@/components/driver/ChoiceChip';
import { Banner, BANNER_ICONS, Button, ConfirmDialog, ListFooter } from '@/components/ui';
import { Border, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useKeyboardFocusRing } from '@/hooks/use-keyboard-focus-ring';
import { useTheme } from '@/hooks/use-theme';
import type { ShiftStatus } from '@/services/admin';
import {
  addTrip,
  cancelShift,
  cancelTrip,
  createShift,
  getShift,
  listShifts,
  reassignVehicle,
  updateShift,
  updateTrip,
  type AdminShift,
  type NewShift,
  type NewTrip,
  type ShiftChanges,
  type TripBrief,
  type TripChanges,
} from '@/services/admin/shifts';
import { ApiError } from '@/services/api';

import { Empty, PagedFooter } from './async';
import { dayTime, hhmm, SHIFT_STATUS } from './labels';
import { ShiftForm } from './ShiftForm';
import { shiftActions, shiftErrorText, tripActions } from './shiftRules';
import { TripForm } from './TripForm';
import { usePagedList } from './use-paged-list';
import { VehiclePicker } from './VehiclePicker';

type Notice = { kind: 'success' | 'error'; text: string };
type Confirm = { title: string; message?: string; confirmLabel: string; onConfirm: () => void };
// El contenido se conserva al cerrar para que el diálogo no quede vacío durante su animación.
type ConfirmState = (Confirm & { open: boolean }) | null;
type FormState = { mode: 'create' } | { mode: 'edit'; shift: AdminShift } | null;

const FILTERS: { label: string; status?: ShiftStatus }[] = [
  { label: 'Programados', status: 'SCHEDULED' },
  { label: 'En curso', status: 'IN_PROGRESS' },
  { label: 'Todos' },
];

const errText = (e: unknown) =>
  e instanceof ApiError
    ? shiftErrorText(e.code, e.message)
    : 'Ocurrió un error inesperado. Inténtalo de nuevo.';

export default function ShiftsPanel() {
  const theme = useTheme();
  const [filter, setFilter] = useState(0);
  const status = FILTERS[filter].status;
  const fetchPage = useCallback((page: number) => listShifts(page, status), [status]);
  const {
    items: shifts,
    total,
    loading,
    loadingMore,
    error,
    loadMore,
    reload,
    retry,
    replaceItem,
    removeItem,
    hasMore,
  } = usePagedList(fetchPage);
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

  // Las acciones reemplazan la fila con el turno actualizado; 'reload' recarga la lista.
  const run = async (
    action: () => Promise<AdminShift | 'reload'>,
    success: string,
  ): Promise<boolean> => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    setNotice(null);
    setConfirm(null);
    try {
      const result = await action();
      if (result === 'reload') {
        await reload();
      } else if (status && result.status !== status) {
        removeItem((item) => item.id === result.id);
      } else {
        replaceItem((item) => item.id === result.id, result);
      }
      // Un formulario abierto sobre un turno que ya no se puede editar fallaría al guardar.
      if (result !== 'reload' && result.status !== 'SCHEDULED') {
        setForm((f) => (f?.mode === 'edit' && f.shift.id === result.id ? null : f));
      }
      setNotice({ kind: 'success', text: success });
      return true;
    } catch (e) {
      setNotice({ kind: 'error', text: errText(e) });
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  // Las rutas de viajes responden el viaje: el turno se vuelve a pedir para la fila. Si esa
  // consulta falla, la acción ya se hizo: se recarga la lista en vez de mostrar un error que
  // invitaría a repetirla (un viaje sin orden se agregaría dos veces).
  const runTrip = (shiftId: number, action: () => Promise<unknown>, success: string) =>
    run(async () => {
      await action();
      return getShift(shiftId).catch((): 'reload' => 'reload');
    }, success);

  const openForm = (next: FormState) => {
    setNotice(null);
    setFormKey((k) => k + 1);
    setForm(next);
  };

  const submitShift = async (data: NewShift | ShiftChanges) => {
    const ok =
      form?.mode === 'edit'
        ? await run(() => updateShift(form.shift.id, data), 'Turno actualizado.')
        : await run(async () => {
            await createShift(data as NewShift);
            return 'reload';
          }, 'Turno creado.');
    if (ok) setForm(null);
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
        <ShiftForm
          key={formKey}
          shift={form.mode === 'edit' ? form.shift : undefined}
          busy={busy}
          onCancel={() => setForm(null)}
          onSubmit={(data) => void submitShift(data)}
        />
      ) : (
        <Button
          label="Crear turno"
          icon={CalendarPlus}
          variant="secondary"
          disabled={busy}
          onPress={() => openForm({ mode: 'create' })}
        />
      )}

      <View role="radiogroup" accessibilityLabel="Mostrar turnos" style={styles.filters}>
        {FILTERS.map((f, i) => (
          <ChoiceChip
            key={f.label}
            label={f.label}
            selected={filter === i}
            onPress={() => {
              setSelected(null);
              setFilter(i);
            }}
          />
        ))}
      </View>

      {loading ? (
        <Text style={[Type.body, { color: theme.text }]}>Cargando…</Text>
      ) : shifts.length === 0 && error ? (
        <ListFooter
          loading={false}
          loadingLabel="Cargando más"
          error={{ title: 'No se pudo cargar', message: error }}
          onRetry={() => void reload()}
        />
      ) : shifts.length === 0 ? (
        <Empty text="No hay turnos con ese estado." />
      ) : (
        <>
          {shifts.map((s) => (
            <ShiftItem
              key={s.id}
              shift={s}
              open={selected === s.id}
              busy={busy}
              onToggle={() => setSelected(selected === s.id ? null : s.id)}
              onEdit={() => openForm({ mode: 'edit', shift: s })}
              onCancel={() =>
                setConfirm({
                  title: 'Cancelar turno',
                  message: `Se cancelarán el turno de ${s.driver.name} y sus viajes programados, y se le avisará.`,
                  confirmLabel: 'Cancelar turno',
                  onConfirm: () => void run(() => cancelShift(s.id), 'Turno cancelado.'),
                })
              }
              onReassign={(vehicleId) =>
                run(() => reassignVehicle(s.id, vehicleId), 'Vehículo del turno cambiado.')
              }
              onAddTrip={(data) => runTrip(s.id, () => addTrip(s.id, data), 'Viaje agregado.')}
              onEditTrip={(tripId, changes) =>
                runTrip(s.id, () => updateTrip(tripId, changes), 'Viaje actualizado.')
              }
              onCancelTrip={(trip) =>
                setConfirm({
                  title: `Cancelar viaje ${trip.sequence}`,
                  message:
                    trip.status === 'IN_PROGRESS'
                      ? 'El viaje está en curso: se cerrará y se avisará a los pasajeros con solicitudes.'
                      : 'Se avisará al conductor.',
                  confirmLabel: 'Cancelar viaje',
                  onConfirm: () =>
                    void runTrip(s.id, () => cancelTrip(trip.id), 'Viaje cancelado.'),
                })
              }
            />
          ))}
          <PagedFooter
            count={shifts.length}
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
        cancelLabel="Volver"
        destructive
        loading={busy}
        onConfirm={() => confirm?.onConfirm()}
        onCancel={() => setConfirm(null)}
      />
    </View>
  );
}

type Editing = { kind: 'reassign' } | { kind: 'addTrip' } | { kind: 'editTrip'; trip: TripBrief } | null;

function ShiftItem({
  shift: s,
  open,
  busy,
  onToggle,
  onEdit,
  onCancel,
  onReassign,
  onAddTrip,
  onEditTrip,
  onCancelTrip,
}: {
  shift: AdminShift;
  open: boolean;
  busy: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onCancel: () => void;
  onReassign: (vehicleId: number) => Promise<boolean>;
  onAddTrip: (data: NewTrip) => Promise<boolean>;
  onEditTrip: (tripId: number, changes: TripChanges) => Promise<boolean>;
  onCancelTrip: (trip: TripBrief) => void;
}) {
  const theme = useTheme();
  const focus = useKeyboardFocusRing();
  const [editing, setEditing] = useState<Editing>(null);
  const [vehicleId, setVehicleId] = useState<number | null>(null);
  const actions = shiftActions(s.status);
  const statusLabel = SHIFT_STATUS[s.status] ?? s.status;
  const vehicle = s.vehicle?.identifier ?? 'sin vehículo';
  const schedule = `${dayTime(s.scheduledStart)} a ${hhmm(s.scheduledEnd)}`;

  const close = () => {
    setEditing(null);
    setVehicleId(null);
  };
  const done = (ok: boolean) => {
    if (ok) close();
  };

  return (
    <View style={[styles.row, { borderTopColor: theme.border }]}>
      <Pressable
        role="button"
        accessibilityLabel={`Turno de ${s.driver.name}, vehículo ${vehicle}, ${schedule}, ${statusLabel}`}
        aria-expanded={open}
        onPress={onToggle}
        {...focus.handlers}
        style={[styles.rowHead, focus.ringStyle]}
      >
        <Text style={[Type.bodyStrong, { color: theme.text }]}>{`${s.driver.name} · ${vehicle}`}</Text>
        <Text style={[Type.caption, { color: theme.text }]}>{`${schedule} · ${statusLabel}`}</Text>
      </Pressable>

      {open && (
        <View style={styles.actions}>
          {s.trips.length === 0 ? (
            <Text style={[Type.caption, { color: theme.text }]}>Sin viajes asignados.</Text>
          ) : (
            s.trips.map((t) => (
              <View key={t.id} style={styles.trip}>
                <Text style={[Type.body, { color: theme.text }]}>
                  {`Viaje ${t.sequence} · ${hhmm(t.scheduledStart)} · ${SHIFT_STATUS[t.status] ?? t.status}`}
                </Text>
                <View style={styles.tripActions}>
                  {tripActions(t.status).includes('edit') && (
                    <Button
                      label={`Editar viaje ${t.sequence}`}
                      variant="secondary"
                      fullWidth={false}
                      disabled={busy || editing !== null}
                      onPress={() => setEditing({ kind: 'editTrip', trip: t })}
                    />
                  )}
                  {tripActions(t.status).includes('cancel') && (
                    <Button
                      label={`Cancelar viaje ${t.sequence}`}
                      variant="secondary"
                      fullWidth={false}
                      disabled={busy || editing !== null}
                      onPress={() => onCancelTrip(t)}
                    />
                  )}
                </View>
              </View>
            ))
          )}

          {editing?.kind === 'editTrip' && (
            <TripForm
              key={`edit-${editing.trip.id}`}
              shift={s}
              trip={editing.trip}
              busy={busy}
              onCancel={close}
              onSubmit={(data) => void onEditTrip(editing.trip.id, data).then(done)}
            />
          )}
          {editing?.kind === 'addTrip' && (
            <TripForm
              key="add"
              shift={s}
              busy={busy}
              onCancel={close}
              onSubmit={(data) => void onAddTrip(data as NewTrip).then(done)}
            />
          )}
          {editing?.kind === 'reassign' && (
            <View style={[styles.form, { borderColor: theme.border }]}>
              <Text role="heading" style={[Type.bodyStrong, { color: theme.text }]}>
                {`Cambiar el vehículo ${vehicle}`}
              </Text>
              <VehiclePicker
                selected={vehicleId}
                onSelect={setVehicleId}
                exclude={s.vehicle?.id}
                disabled={busy}
              />
              <Button
                label="Cambiar vehículo"
                disabled={busy || vehicleId === null}
                onPress={() => vehicleId !== null && void onReassign(vehicleId).then(done)}
              />
              <Button label="Cancelar" variant="secondary" disabled={busy} onPress={close} />
            </View>
          )}

          {editing === null && (
            <>
              {actions.includes('addTrip') && (
                <Button
                  label="Agregar viaje"
                  variant="secondary"
                  disabled={busy}
                  onPress={() => setEditing({ kind: 'addTrip' })}
                />
              )}
              {actions.includes('reassign') && (
                <Button
                  label="Cambiar vehículo"
                  variant="secondary"
                  disabled={busy}
                  onPress={() => setEditing({ kind: 'reassign' })}
                />
              )}
              {actions.includes('edit') && (
                <Button label="Editar turno" variant="secondary" disabled={busy} onPress={onEdit} />
              )}
              {actions.includes('cancel') && (
                <Button label="Cancelar turno" destructive disabled={busy} onPress={onCancel} />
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
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  row: { borderTopWidth: Border.thin, paddingTop: Spacing.two, gap: Spacing.two },
  rowHead: {
    gap: Spacing.one,
    minHeight: Touch.min,
    justifyContent: 'center',
    borderRadius: Radius.sm,
  },
  actions: { gap: Spacing.two },
  trip: { gap: Spacing.one },
  tripActions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  form: {
    gap: Spacing.two,
    borderWidth: Border.thin,
    borderRadius: Radius.lg,
    padding: Spacing.three,
  },
});
