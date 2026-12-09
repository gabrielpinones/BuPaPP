import { api, setApiGuestToken } from './api';
import { readItem, removeItem, saveItem } from './storage';

const GUEST_KEY = 'voybus_guest_token';
const GUEST_INFO_KEY = 'voybus_guest_info';

// Datos de la sesion de invitado que entrega POST /guest/sessions (sin el token).
export interface GuestInfo {
  guestSessionId: string;
  expiresAt: string;
}

type CreateGuestResponse = GuestInfo & { token: string };

export const getStoredGuestToken = () => readItem(GUEST_KEY);

export async function startGuestSession() {
  const { token, guestSessionId, expiresAt } = await api.post<CreateGuestResponse>('/guest/sessions');
  const info: GuestInfo = { guestSessionId, expiresAt };
  setApiGuestToken(token);
  await saveItem(GUEST_KEY, token);
  await saveItem(GUEST_INFO_KEY, JSON.stringify(info));
  return info;
}

<<<<<<< HEAD
// Restaura la sesion de invitado guardada, sin red; devuelve null si falta algo.
=======
// Restaura la sesion de invitado guardada, sin red; devuelve null si falta algo o ya vencio.
>>>>>>> origin/front/pasajero
export async function restoreGuestSession() {
  const token = await getStoredGuestToken();
  const raw = await readItem(GUEST_INFO_KEY);
  let info: GuestInfo | null = null;
  try {
    info = raw ? (JSON.parse(raw) as GuestInfo) : null;
  } catch {
    info = null;
  }
<<<<<<< HEAD
  if (!token || !info?.guestSessionId || !info.expiresAt) {
=======
  const expiresAtMs = info?.expiresAt ? Date.parse(info.expiresAt) : Number.NaN;
  if (!token || !info?.guestSessionId || Number.isNaN(expiresAtMs) || expiresAtMs <= Date.now()) {
>>>>>>> origin/front/pasajero
    await endGuestSession();
    return null;
  }
  setApiGuestToken(token);
  return info;
}

export async function endGuestSession() {
  setApiGuestToken(null);
  await removeItem(GUEST_KEY);
  await removeItem(GUEST_INFO_KEY);
}
