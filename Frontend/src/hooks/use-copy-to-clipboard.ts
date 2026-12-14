import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState } from 'react';

const COPIED_MS = 2000;

/** Copia texto y deja `copied` en true durante 2 s. `copy` devuelve false si el portapapeles falló. */
export function useCopyToClipboard() {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  function reset() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setCopied(false);
  }

  async function copy(text: string) {
    try {
      if (!(await Clipboard.setStringAsync(text))) return false;
    } catch {
      return false;
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    setCopied(true);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setCopied(false);
    }, COPIED_MS);
    return true;
  }

  return { copied, copy, reset };
}
