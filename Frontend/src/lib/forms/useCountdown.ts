import { useEffect, useState } from 'react';

// VERIFICATION_CODE.RESEND_SECONDS de Backend/src/config/constants.js.
export const RESEND_SECONDS = 60;

/** Cuenta regresiva en segundos calculada desde una marca de tiempo: no pierde segundos si la pestaña se duerme. */
export function useCountdown() {
  const [endsAt, setEndsAt] = useState(0);
  const [now, setNow] = useState(0);
  const running = endsAt > now;

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);

  const start = (seconds: number) => {
    const current = Date.now();
    setNow(current);
    setEndsAt(current + seconds * 1000);
  };

  return { seconds: running ? Math.ceil((endsAt - now) / 1000) : 0, start };
}
