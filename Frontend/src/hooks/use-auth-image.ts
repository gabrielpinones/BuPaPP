import { useEffect, useState } from 'react';
import { Platform, type ImageURISource } from 'react-native';

import { authImageSource } from '@/services/api';

// En nativo devuelve URI con cabecera Authorization; en web descarga con fetch y crea un blob URL.
export function useAuthImageState(path: string | null | undefined): {
  source: ImageURISource | null;
  failed: boolean;
} {
  const target = authImageSource(path);
  const targetUri = target?.uri ?? null;
  const [resolved, setResolved] = useState<{ uri: string; objectUrl: string } | null>(null);
  const [failedUri, setFailedUri] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const source = authImageSource(path);
    if (!source) return;

    let active = true;
    let createdUrl: string | null = null;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;

    fetch(source.uri, {
      headers: source.headers,
      signal: controller?.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.blob();
      })
      .then((blob) => {
        const objectUrl = URL.createObjectURL(blob);
        if (!active) {
          URL.revokeObjectURL(objectUrl);
          return;
        }
        createdUrl = objectUrl;
        setResolved({ uri: source.uri, objectUrl });
        setFailedUri((prev) => (prev === source.uri ? null : prev));
      })
      .catch(() => {
        if (active) {
          setResolved((prev) => (prev?.uri === source.uri ? null : prev));
          setFailedUri(source.uri);
        }
      });

    return () => {
      active = false;
      controller?.abort();
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [path]);

  const failed = targetUri !== null && failedUri === targetUri;
  if (!target || !targetUri) return { source: null, failed };
  if (Platform.OS !== 'web') return { source: target, failed };
  if (resolved && resolved.uri === targetUri) {
    return { source: { uri: resolved.objectUrl }, failed };
  }
  return { source: null, failed };
}

export const useAuthImage = (path: string | null | undefined): ImageURISource | null =>
  useAuthImageState(path).source;
