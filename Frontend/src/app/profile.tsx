import { Redirect, useRouter } from 'expo-router';
import { Bell, CircleAlert, History, KeyRound, LogOut, ShieldCheck, Star, SunMoon, Trash2, UserPen } from 'lucide-react-native';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import {
  AccountRow,
  AccountScreen,
  Avatar,
  SectionTitle,
  ThemeChoice,
  type AccountRowProps,
} from '@/components/account';
import { Banner, Button, Card, ConfirmDialog } from '@/components/ui';
import '@/components/passenger/session-cleanup';
import { Spacing, Type } from '@/constants/theme';
import {
  getColorSchemeChoice,
  subscribeColorSchemeChoice,
  type ColorSchemeChoice,
} from '@/hooks/color-scheme-store';
import { useTheme } from '@/hooks/use-theme';
import type { ThemePreference } from '@/services/meService';
import { useSession } from '@/services/session';
import { loadThemePreference, saveGuestThemePreference } from '@/services/themePreference';

const ROLE_LABEL = { driver: 'Conductor', admin: 'Administrador' } as const;

const CHOICE_LABEL: Record<ColorSchemeChoice, string> = {
  auto: 'Automática',
  light: 'Clara',
  dark: 'Oscura',
};

const CHOICE_TO_PREFERENCE: Record<ColorSchemeChoice, ThemePreference> = {
  auto: 'AUTO',
  light: 'LIGHT',
  dark: 'DARK',
};

// Filas de «Tu actividad». Cada una es una línea: { icon, title, subtitle?, href }. Mientras no haya
// ninguna, la sección no se muestra.
const ACTIVITY_ROWS: AccountRowProps[] = [
  { icon: Star, title: 'Favoritos', subtitle: 'Líneas y paraderos guardados', href: '/favoritos' },
  {
    icon: History,
    title: 'Historial de viajes',
    subtitle: 'Viajes y paradas solicitadas',
    href: '/historial',
  },
];

function RowSection({ title, rows }: { title: string; rows: AccountRowProps[] }) {
  if (rows.length === 0) return null;
  return (
    <View>
      <SectionTitle>{title}</SectionTitle>
      {rows.map((row) => (
        <AccountRow key={row.title} {...row} />
      ))}
    </View>
  );
}

export default function ProfileScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { status, user, signOut } = useSession();
  const colorChoice = useSyncExternalStore(
    subscribeColorSchemeChoice,
    getColorSchemeChoice,
    getColorSchemeChoice,
  );
  const [confirmingExit, setConfirmingExit] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [guestThemeError, setGuestThemeError] = useState(false);

  // Si se entra directo a /profile (sin pasar por las pestañas) nadie ha aplicado aún el tema guardado.
  useEffect(() => {
    if (status !== 'user' && status !== 'guest') return;
    loadThemePreference(status).catch(() => {});
  }, [status]);

  if (status === 'restoring') {
    return (
      <View style={[styles.loading, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.primary} accessibilityLabel="Cargando" />
      </View>
    );
  }
  if (status === 'none') return <Redirect href="/login" />;

  const isGuest = status === 'guest';
  const isUser = status === 'user';
  const isStaff = status === 'driver' || status === 'admin';

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const handleExit = async () => {
    setExiting(true);
    await signOut();
    router.replace('/login');
  };

  const handleGuestTheme = async (next: ThemePreference) => {
    setGuestThemeError(false);
    try {
      await saveGuestThemePreference(next);
    } catch {
      setGuestThemeError(true);
    }
  };

  const contact = user?.email ?? user?.phone ?? null;
  const twoFactorOn = user?.twoFactorEnabled === true;
  const usesGoogle = user?.authProvider === 'GOOGLE';

  const preferenceRows: AccountRowProps[] = [
    { icon: SunMoon, title: 'Apariencia', subtitle: CHOICE_LABEL[colorChoice], href: '/preferencias' },
    {
      icon: Bell,
      title: 'Notificaciones',
      subtitle: 'Viaje, incidencias y líneas favoritas',
      href: '/preferencias',
    },
  ];

  const staffPreferenceRows: AccountRowProps[] = [
    preferenceRows[0],
    { icon: Bell, title: 'Notificaciones', subtitle: 'Qué avisos llegan al teléfono', href: '/preferencias' },
  ];

  const securityRows: AccountRowProps[] = [
    { icon: UserPen, title: 'Editar perfil', subtitle: 'Nombre, alias, foto y correo', href: '/editar-perfil' },
    usesGoogle
      ? { icon: KeyRound, title: 'Cambiar contraseña', subtitle: 'Tu cuenta usa Google para entrar.' }
      : { icon: KeyRound, title: 'Cambiar contraseña', href: '/cambiar-contrasena' },
    {
      icon: ShieldCheck,
      title: 'Verificación en dos pasos',
      subtitle: twoFactorOn ? 'Activada' : 'Desactivada',
      href: '/seguridad',
    },
    // Solo el pasajero elimina su cuenta; la de conductor o admin la gestiona un administrador.
    ...(isUser
      ? [
          {
            icon: Trash2,
            title: 'Eliminar cuenta',
            subtitle: 'Borra tu perfil, favoritos e historial',
            href: '/eliminar-cuenta' as const,
          },
        ]
      : []),
  ];

  return (
    <AccountScreen title="Tu cuenta" onBack={handleBack}>
      <View style={styles.identity}>
        <Avatar name={isGuest ? null : user?.name} photoUrl={user?.photoUrl} size={64} guest={isGuest} />
        <View style={styles.identityTexts}>
          <Text style={[Type.title, { color: theme.text }]}>
            {isGuest ? 'Invitado' : (user?.name ?? 'Tu cuenta')}
          </Text>
          {isGuest ? (
            <Text style={[Type.body, { color: theme.textSecondary }]}>Usas VoyBus sin cuenta.</Text>
          ) : null}
          {contact ? <Text style={[Type.body, { color: theme.textSecondary }]}>{contact}</Text> : null}
          {user?.alias ? (
            <Text style={[Type.caption, { color: theme.textSecondary }]}>Alias: {user.alias}</Text>
          ) : null}
          {status === 'driver' || status === 'admin' ? (
            <Text style={[Type.caption, { color: theme.textSecondary }]}>{ROLE_LABEL[status]}</Text>
          ) : null}
        </View>
      </View>

      {isUser || isStaff ? (
        <>
          {isUser ? <RowSection title="Tu actividad" rows={ACTIVITY_ROWS} /> : null}
          <RowSection title="Preferencias" rows={isStaff ? staffPreferenceRows : preferenceRows} />
          <RowSection title="Seguridad" rows={securityRows} />
        </>
      ) : null}

      {isGuest ? (
        <>
          <Card>
            <Text role="heading" aria-level={2} style={[Type.heading, { color: theme.text }]}>
              Crea tu cuenta
            </Text>
            <Text style={[Type.body, { color: theme.text }]}>
              Con una cuenta guardas tus favoritos, ves tu historial y recibes avisos de tus líneas.
            </Text>
            <View style={styles.cardActions}>
              <Button label="Crear cuenta" onPress={() => router.push('/register')} />
              <Button label="Iniciar sesión" variant="secondary" onPress={() => router.push('/login')} />
            </View>
          </Card>
          <View style={styles.themeSection}>
            <SectionTitle>Apariencia</SectionTitle>
            {guestThemeError ? (
              <Banner
                variant="error"
                icon={CircleAlert}
                title="No se pudo guardar tu elección."
                message="Inténtalo de nuevo."
              />
            ) : null}
            <ThemeChoice value={CHOICE_TO_PREFERENCE[colorChoice]} onChange={handleGuestTheme} />
          </View>
        </>
      ) : null}

      <Button
        label={isGuest ? 'Salir del modo invitado' : 'Cerrar sesión'}
        icon={LogOut}
        destructive
        onPress={() => setConfirmingExit(true)}
      />

      <ConfirmDialog
        visible={confirmingExit}
        destructive
        icon={LogOut}
        title={isGuest ? '¿Salir del modo invitado?' : '¿Cerrar sesión?'}
        message={
          isGuest
            ? 'Cerraremos tu sesión de invitado y volverás a la pantalla de inicio de sesión.'
            : 'Tendrás que ingresar de nuevo para usar tu cuenta.'
        }
        confirmLabel={isGuest ? 'Salir' : 'Cerrar sesión'}
        loading={exiting}
        onConfirm={handleExit}
        onCancel={() => setConfirmingExit(false)}
      />
    </AccountScreen>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  identity: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  identityTexts: { flex: 1, gap: Spacing.half },
  cardActions: { gap: Spacing.two, marginTop: Spacing.two },
  themeSection: { gap: Spacing.two },
});
