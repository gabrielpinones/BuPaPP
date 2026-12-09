import { UserPlus } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Banner, BANNER_ICONS, Button, ConfirmDialog, TextField } from '@/components/ui';
import { Border, Radius, Spacing, Touch, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  createDriver,
  disableUser,
  enableUser,
  listDrivers,
  resendActivation,
  resetTwoFactor,
  updateDriver,
  type DriverChanges,
  type DriverRow,
  type NewDriver,
} from '@/services/admin/drivers';
import { ApiError } from '@/services/api';

type Notice = { kind: 'success' | 'error'; text: string };
type Confirm = { title: string; message?: string; confirmLabel: string; onConfirm: () => void };
type FormState = { mode: 'create' } | { mode: 'edit'; driver: DriverRow } | null;

const errText = (e: unknown) =>
  e instanceof ApiError ? e.message : 'Ocurrió un error inesperado. Inténtalo de nuevo.';

export default function DriversPanel() {
  const theme = useTheme();
  const [drivers, setDrivers] = useState<DriverRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [form, setForm] = useState<FormState>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      const page = await listDrivers();
      setDrivers(page.items);
      setLoadError(null);
    } catch (e) {
      setLoadError(errText(e));
    }
  }, []);

  useEffect(() => {
    let active = true;
    listDrivers()
      .then((page) => {
        if (active) setDrivers(page.items);
      })
      .catch((e) => {
        if (active) setLoadError(errText(e));
      });
    return () => {
      active = false;
    };
  }, []);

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
  const disable = async (d: DriverRow, force = false) => {
    setConfirm(null);
    setBusy(true);
    setNotice(null);
    try {
      await disableUser(d.driverId, force);
      await reload();
      setNotice({ kind: 'success', text: `${d.name} quedó deshabilitado.` });
    } catch (e) {
      if (!force && e instanceof ApiError && e.code === 'SHIFTS_IN_PROGRESS') {
        setConfirm({
          title: 'Turnos programados',
          message: `${e.message} Si continúas, esos turnos se cancelarán.`,
          confirmLabel: 'Cancelar turnos y deshabilitar',
          onConfirm: () => void disable(d, true),
        });
      } else {
        setNotice({ kind: 'error', text: errText(e) });
      }
    } finally {
      setBusy(false);
    }
  };

  const submitCreate = async (data: NewDriver) => {
    const ok = await run(
      () => createDriver(data),
      `Conductor creado. Se envió el enlace de activación a ${data.email}.`,
    );
    if (ok) setForm(null);
  };

  const submitEdit = async (id: number, changes: DriverChanges) => {
    const ok = await run(() => updateDriver(id, changes), 'Datos actualizados.');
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
      {loadError && (
        <Banner
          variant="error"
          icon={BANNER_ICONS.error}
          title="No se pudo cargar"
          message={loadError}
        />
      )}

      {form ? (
        <DriverForm
          key={form.mode === 'edit' ? form.driver.driverId : 'new'}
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
          onPress={() => {
            setNotice(null);
            setForm({ mode: 'create' });
          }}
        />
      )}

      {!drivers ? (
        loadError ? null : <Text style={[Type.body, { color: theme.text }]}>Cargando…</Text>
      ) : drivers.length === 0 ? (
        <Text style={[Type.body, { color: theme.text }]}>No hay conductores registrados.</Text>
      ) : (
        drivers.map((d) => {
          const open = selected === d.driverId;
          const active = d.accountStatus === 'ACTIVE';
          return (
            <View key={d.driverId} style={[styles.row, { borderTopColor: theme.border }]}>
              <Pressable
                role="button"
                accessibilityLabel={d.name}
                accessibilityState={{ expanded: open }}
                onPress={() => setSelected(open ? null : d.driverId)}
                style={styles.rowHead}
              >
                <Text style={[Type.bodyStrong, { color: theme.text }]}>{d.name}</Text>
                <Text style={[Type.caption, { color: theme.text }]}>{d.email}</Text>
                <Text style={[Type.caption, { color: theme.text }]}>
                  {`RUT ${d.rut} · Cuenta ${active ? 'activa' : 'deshabilitada'}`}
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
                  <Button
                    label="Editar datos"
                    variant="secondary"
                    disabled={busy}
                    onPress={() => {
                      setNotice(null);
                      setForm({ mode: 'edit', driver: d });
                    }}
                  />
                  <Button
                    label="Reenviar activación"
                    variant="secondary"
                    disabled={busy}
                    onPress={() =>
                      void run(
                        () => resendActivation(d.driverId),
                        `Enlace de activación reenviado a ${d.email}.`,
                      )
                    }
                  />
                  {d.twoFactorEnabled && (
                    <Button
                      label="Restablecer verificación en dos pasos"
                      variant="secondary"
                      disabled={busy}
                      onPress={() =>
                        setConfirm({
                          title: 'Restablecer verificación',
                          message: `Se desactivará la verificación en dos pasos de ${d.name}. Tendrá que configurarla de nuevo.`,
                          confirmLabel: 'Restablecer',
                          onConfirm: () => {
                            setConfirm(null);
                            void run(
                              () => resetTwoFactor(d.driverId),
                              'Verificación en dos pasos restablecida.',
                            );
                          },
                        })
                      }
                    />
                  )}
                  {active ? (
                    <Button
                      label="Deshabilitar cuenta"
                      destructive
                      disabled={busy}
                      onPress={() =>
                        setConfirm({
                          title: `Deshabilitar a ${d.name}`,
                          message: 'No podrá iniciar sesión y sus sesiones abiertas se cerrarán.',
                          confirmLabel: 'Deshabilitar',
                          onConfirm: () => void disable(d),
                        })
                      }
                    />
                  ) : (
                    <Button
                      label="Habilitar cuenta"
                      disabled={busy}
                      onPress={() =>
                        void run(() => enableUser(d.driverId), `${d.name} quedó habilitado.`)
                      }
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

    // Solo se envía lo que cambió.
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
      <Text role="heading" style={[Type.heading, { color: theme.text }]}>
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
  rowHead: { gap: Spacing.one, minHeight: Touch.min, justifyContent: 'center' },
  actions: { gap: Spacing.two },
  form: {
    gap: Spacing.three,
    borderWidth: Border.thin,
    borderRadius: Radius.lg,
    padding: Spacing.three,
  },
});