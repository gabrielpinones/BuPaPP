import { useSyncExternalStore } from "react";
import { z } from "zod";
import { sessionUserSchema } from "@/lib/api/schemas";

export const SESSION_KEY = "voybus.admin.session";

const sessionSchema = z.object({
  token: z.string().min(1),
  expiresAt: z.string(),
  user: sessionUserSchema,
});
export type AdminSession = z.infer<typeof sessionSchema>;

const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cachedSession: AdminSession | null = null;

function storage(): Storage | null {
  return typeof window === "undefined" ? null : window.sessionStorage;
}

function emit() {
  for (const listener of listeners) listener();
}

export function getSession(): AdminSession | null {
  const raw = storage()?.getItem(SESSION_KEY) ?? null;
  if (raw === cachedRaw) return cachedSession;
  cachedRaw = raw;
  cachedSession = null;
  if (raw) {
    try {
      const parsed = sessionSchema.safeParse(JSON.parse(raw));
      if (parsed.success && Date.parse(parsed.data.expiresAt) > Date.now()) {
        cachedSession = parsed.data;
      }
    } catch {
      cachedSession = null;
    }
  }
  return cachedSession;
}

export function saveSession(session: AdminSession) {
  storage()?.setItem(SESSION_KEY, JSON.stringify(sessionSchema.parse(session)));
  emit();
}

export function clearSession() {
  storage()?.removeItem(SESSION_KEY);
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === SESSION_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** undefined mientras no se puede leer sessionStorage (render en el servidor e hidratación). */
export function useSession(): AdminSession | null | undefined {
  return useSyncExternalStore<AdminSession | null | undefined>(
    subscribe,
    getSession,
    () => undefined,
  );
}
