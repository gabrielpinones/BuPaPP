import { useCallback, useState } from 'react';

export type Confirm = { title: string; message?: string; confirmLabel: string; onConfirm: () => void };
// El contenido se conserva al cerrar para que el diálogo no quede vacío durante su animación.
export type ConfirmState = (Confirm & { open: boolean }) | null;

export function useConfirmState() {
  const [confirm, setConfirmState] = useState<ConfirmState>(null);

  const askConfirm = useCallback(
    (next: Confirm | null) =>
      setConfirmState((prev) => (next ? { ...next, open: true } : prev && { ...prev, open: false })),
    [],
  );

  return { confirm, askConfirm };
}
