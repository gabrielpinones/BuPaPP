import { UserPlus } from 'lucide-react-native';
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
import {
  createDriver,
  disableUser,
  enableUser,
  resendActivation,
  resetTwoFactor,
  updateDriver,
  type DriverChanges,
  type DriverRow,
  type NewDriver,
} from '@/services/admin/drivers';
import { api, ApiError, qs, type Paged } from '@/services/api';

import { Empty, PagedFooter } from './async';
import { DriverShifts } from './DriverShifts';
import type { SectionBodyProps } from './SectionBodies';
import { usePagedList } from './use-paged-list';

type Notice = { kind: 'success' | 'error'; text: string };
type Confirm = { title: string; message?: string; confirmLabel: string; onConfirm: () => void };
// El contenido se conserva al cerrar para que el diálogo no quede vacío durante su animación.
type ConfirmState = (Confirm & { open: boolean }) | null;
type FormState = { mode: 'create' } | { mode: 'edit'; driver: DriverRow } | null;

const PAGE_SIZE = 20;
const fetchDrivers = (page: number) =>
  api.get<Paged<DriverRow>>(`/admin/drivers${qs({ page, pageSize: PAGE_SIZE })}`);

const errText = (e: unknown) =>
  e instanceof ApiError ? e.message : 'Ocurrió un error inesperado. Inténtalo de nuevo.';

export default function DriversPanel({ onChanged }: SectionBodyProps) {
  const theme = useTheme();
  const {
    items: drivers,
    total,
    loading,
    loadingMore,
    error,
    loadMore,
    reload,
    retry,
    replaceItem,
    hasMore,
  } = usePagedList(fetchDrivers);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [form, setForm] = useState<FormState>(null);
  const [formKey, setFormKey] = useState(0);
  const [confirm, setConfirmState] = useState<ConfirmState>(null);
  const setConfirm = (next: Confirm | null) =>
    setConfirmState((prev) => (next ? { ...next, open: true } : prev && { ...prev, open: false }));
  const [busy, setBusy] = useState(false);
  // Sube cuando cambia el estado de la cuenta: la fila abierta vuelve a pedir sus turnos.
  const [detailVersion, setDetailVersion] = useState(0);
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

  // La fila se reemplaza con su versión actualizada; solo el alta recarga la lista.
  const run = async (
    action: () => Promise<DriverRow | 'reload' | null>,
    success: string,
  ): Promise<boolean> => {
    if (!begin()) return false;
    try {
      const row = await action();
      if (row === 'reload') await reload();
      else if (row) replaceItem((item) => item.driverId === row.driverId, row);
      setNotice({ kind: 'success', text: success });
      return true;
    } catch (e) {
      setNotice({ kind: 'error', text: errText(e) });
      return false;
    } finally {
      end();
    }
  };

  // Con turnos programados el backend responde 409 y pide confirmar la cancelación en cascada;
  // con un turno en curso (ACTIVE_SHIFT) no hay forma de forzarlo.
  const disable = async (d: DriverRow, force = false) => {
    setConfirm(null);
    if (!begin()) return;
    try {
      const res = await disableUser(d.driverId, force);
      replaceItem((item) => item.driverId === d.driverId, { ...d, accountStatus: res.status });
      setDetailVersion((v) => v + 1);
      setNotice({
        kind: 'success',
        text: `${d.name} quedó deshabilitado.${
          res.cancelledShifts ? ' Se cancelaron sus turnos programados.' : ''
        }`,
      });
    } catch (e) {
      if (!force && e instanceof ApiError && e.code === 'SHIFTS_IN_PROGRESS') {
        setConfirm({
          title: 'Turnos programados',
          message: 'Tiene turnos programados. Si lo deshabilitas, se cancelan junto con sus viajes.',
          confirmLabel: 'Cancelar turnos y deshabilitar',
          onConfirm: () => void disable(d, true),
        });
      } else if (e instanceof ApiError && e.code === 'ACTIVE_SHIFT') {
        setNotice({
          kind: 'error',
          text: 'Tiene un turno en curso. Podrás deshabilitarlo cuando termine.',
        });
      } else {
        setNotice({ kind: 'error', text: errText(e) });
      }
    } finally {
      end();
    }
  };

  const submitCreate = async (data: NewDriver) => {
    const ok = await run(
      async () => {
        await createDriver(data);
        return 'reload';
      },
      `Conductor creado. Se envió el enlace de activación a ${data.email}.`,
    );
    if (ok) {
      setForm(null);
      onChanged();
    }
  };

  const submitEdit = async (id: number, changes: DriverChanges) => {
    const ok = await run(
      () => updateDriver(id, changes),
      'Datos actualizados.',
    );
    if (ok) setForm(null);
  };

  const openForm = (next: FormState) => {
    setNotice(null);
    // Reabrir el mismo conductor tras guardar debe partir de sus datos actuales.
    setFormKey((k) => k + 1);
    setForm(next);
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
        <DriverForm
          key={formKey}
          driver={form.mode === 'edit' ? form.driver : undefined}
          busy={busy}
          onCancel={() => setForm(null)}
          onCreate={(data) => void submitCreate(data)}
          onEdit={(id, changes) => void submitEdit(id, changes)}
        />
      ) : (
        <Button
          label="Nuevo conductor"
          icon={UserPlus}
          variant="secondary"
          disabled={busy}
          onPress={() => openForm({ mode: 'create' })}
        />
      )}

      {loading ? (
        <Text style={[Type.body, { color: theme.text }]}>Cargando…</Text>
      ) : drivers.length === 0 && error ? (
        <ListFooter
          loading={false}
          loadingLabel="Cargando más"
          error={{ title: 'No se pudo cargar', message: error }}
          onRetry={() => void reload()}
        />
      ) : drivers.length === 0 ? (
        <Empty text="No hay conductores registrados." />
      ) : (
        <>
          {drivers.map((d) => (
            <DriverItem
              key={d.driverId}
              driver={d}
              open={selected === d.driverId}
              busy={busy}
              detailVersion={detailVersion}
              onToggle={() => setSelected(selected === d.driverId ? null : d.driverId)}
              onEdit={() => openForm({ mode: 'edit', driver: d })}
              onResend={() =>
                void run(
                  async () => {
                    await resendActivation(d.driverId);
                    return null;
                  },
                  `Enlace de activación reenviado a ${d.email}.`,
                )
              }
              onResetTwoFactor={() =>
                setConfirm({
                  title: 'Restablecer verificación',
                  message: `Se desactivará la verificación en dos pasos de ${d.name}. Tendrá que configurarla de nuevo.`,
                  confirmLabel: 'Restablecer',
                  onConfirm: () => {
                    setConfirm(null);
                    void run(
                      async () => {
                        await resetTwoFactor(d.driverId);
                        return { ...d, twoFactorEnabled: false };
                      },
                      'Verificación en dos pasos restablecida.',
                    );
                  },
                })
              }
              onDisable={() =>
                setConfirm({
                  title: `Deshabilitar a ${d.name}`,
                  message: 'No podrá iniciar sesión y sus sesiones abiertas se cerrarán.',
                  confirmLabel: 'Deshabilitar',
                  onConfirm: () => void disable(d),
                })
              }
              onEnable={() =>
                void run(async () => {
                  try {
                    const res = await enableUser(d.driverId);
                    setDetailVersion((v) => v + 1);
                    return { ...d, accountStatus: res.status };
                  } catch (e) {
                    // Otro admin ya la habilitó: la fila se corrige y run muestra el texto del error.
                    if (e instanceof ApiError && e.status === 409 && e.code === 'CONFLICT') {
                      replaceItem((item) => item.driverId === d.driverId, {
                        ...d,
                        accountStatus: 'ACTIVE',
                      });
                    }
                    throw e;
                  }
                }, `${d.name} quedó habilitado.`)
              }
            />
          ))}
          <PagedFooter
            count={drivers.length}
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

function DriverItem({
  driver: d,
  open,
  busy,
  detailVersion,
  onToggle,
  onEdit,
  onResend,
  onResetTwoFactor,
  onDisable,
  onEnable,
}: {
  driver: DriverRow;
  open: boolean;
  busy: boolean;
  detailVersion: number;
  onToggle: () => void;
  onEdit: () => void;
  onResend: () => void;
  onResetTwoFactor: () => void;
  onDisable: () => void;
  onEnable: () => void;
}) {
  const theme = useTheme();
  const focus = useKeyboardFocusRing();
  const active = d.accountStatus === 'ACTIVE';
  const statusLabel = active ? 'activa' : 'deshabilitada';

  return (
    <View style={[styles.row, { borderTopColor: theme.border }]}>
      <Pressable
        role="button"
        accessibilityLabel={`${d.name}, RUT ${d.rut}, cuenta ${statusLabel}`}
        aria-expanded={open}
        onPress={onToggle}
        {...focus.handlers}
        style={[styles.rowHead, focus.ringStyle]}
      >
        <Text style={[Type.bodyStrong, { color: theme.text }]}>{d.name}</Text>
        <Text style={[Type.caption, { color: theme.text }]}>{d.email}</Text>
        <Text style={[Type.caption, { color: theme.text }]}>
          {`RUT ${d.rut} · Cuenta ${statusLabel}`}
        </Text>
      </Pressable>

      {open && (
        <View style={styles.actions}>
          <Text style={[Type.caption, { color: theme.text }]}>
            {`${d.phone ? `Teléfono ${d.phone}` : 'Sin teléfono'} · ${
              d.twoFactorEnabled
                ? 'Verificación en dos pasos activa'
                : 'Sin verificación en dos pasos'
            }`}
          </Text>
          <DriverShifts driverId={d.driverId} version={detailVersion} />
          <Button label="Editar datos" variant="secondary" disabled={busy} onPress={onEdit} />
          <Button
            label="Reenviar activación"
            variant="secondary"
            disabled={busy}
            onPress={onResend}
          />
          {d.twoFactorEnabled && (
            <Button
              label="Restablecer verificación en dos pasos"
              variant="secondary"
              disabled={busy}
              onPress={onResetTwoFactor}
            />
          )}
          {active ? (
            <Button
              label="Deshabilitar cuenta"
              destructive
              disabled={busy}
              onPress={onDisable}
            />
          ) : (
            <Button label="Habilitar cuenta" disabled={busy} onPress={onEnable} />
          )}
        </View>
      )}
    </View>
  );
}

function DriverForm({
  driver,
  busy,
  onCancel,
  onCreate,
  onEdit,
}: {
  driver?: DriverRow;
  busy: boolean;
  onCancel: () => void;
  onCreate: (data: NewDriver) => void;
  onEdit: (id: number, changes: DriverChanges) => void;
}) {
  const theme = useTheme();
  const editing = driver !== undefined;
  const [name, setName] = useState(driver?.name ?? '');
  const [email, setEmail] = useState('');
  const [rut, setRut] = useState(driver?.rut ?? '');
  const [phone, setPhone] = useState(driver?.phone ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = () => {
    const n = name.trim();
    const e = email.trim().toLowerCase();
    const r = rut.trim();
    const p = phone.trim();

    const next: Record<string, string> = {};
    if (n.length < 2 || n.length > 50) next.name = 'El nombre debe tener entre 2 y 50 caracteres.';
    if (!editing && !/^\S+@\S+\.\S+$/.test(e)) next.email = 'Ingresa un correo válido.';
    if (!/^\d{6,9}-[0-9kK]$/.test(r)) {
      next.rut = 'El RUT debe llevar guion y dígito verificador, por ejemplo 12345678-9.';
    }
    if (p && !/^\+?[1-9]\d{7,14}$/.test(p)) {
      next.phone = 'El teléfono debe tener el formato +56912345678.';
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    if (!driver) {
      onCreate({ name: n, email: e, rut: r, ...(p ? { phone: p } : {}) });
      return;
    }

    const changes: DriverChanges = {};
    if (n !== driver.name) changes.name = n;
    if (r !== driver.rut) changes.rut = r;
    if (p !== (driver.phone ?? '')) changes.phone = p || null;
    if (Object.keys(changes).length === 0) {
      setErrors({ form: 'No hay cambios que guardar.' });
      return;
    }
    onEdit(driver.driverId, changes);
  };

  return (
    <View style={[styles.form, { borderColor: theme.border }]}>
      <Text role="heading" aria-level={3} style={[Type.heading, { color: theme.text }]}>
        {editing ? 'Editar conductor' : 'Nuevo conductor'}
      </Text>

      <TextField
        label="Nombre"
        required
        value={name}
        onChangeText={setName}
        error={errors.name}
        autoCapitalize="words"
      />
      {!editing && (
        <TextField
          label="Correo electrónico"
          help="Aquí llegará el enlace para activar la cuenta."
          required
          value={email}
          onChangeText={setEmail}
          error={errors.email}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />
      )}
      <TextField
        label="RUT"
        help="Con guion y dígito verificador."
        required
        value={rut}
        onChangeText={setRut}
        error={errors.rut}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <TextField
        label="Teléfono (opcional)"
        help="Formato +56912345678."
        value={phone}
        onChangeText={setPhone}
        error={errors.phone}
        keyboardType="phone-pad"
      />

      {errors.form ? (
        <Banner variant="error" icon={BANNER_ICONS.error} title={errors.form} />
      ) : null}

      <Button
        label={editing ? 'Guardar cambios' : 'Crear conductor'}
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
  rowHead: {
    gap: Spacing.one,
    minHeight: Touch.min,
    justifyContent: 'center',
    borderRadius: Radius.sm,
  },
  actions: { gap: Spacing.two },
  form: {
    gap: Spacing.three,
    borderWidth: Border.thin,
    borderRadius: Radius.lg,
    padding: Spacing.three,
  },
});
