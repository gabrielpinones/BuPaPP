import { Redirect } from 'expo-router';

import { AccountScreen, DeleteAccountSection } from '@/components/account';
import { useSession } from '@/services/session';

export default function DeleteAccountScreen() {
  const { status } = useSession();
  // Las cuentas de conductor y administrador las gestiona un administrador (el servidor responde 403).
  if (status !== 'user') return <Redirect href="/profile" />;

  return (
    <AccountScreen title="Eliminar cuenta">
      <DeleteAccountSection />
    </AccountScreen>
  );
}
