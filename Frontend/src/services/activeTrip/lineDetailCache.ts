import { useEffect, useState } from 'react';

import { getLine, type LineDetail } from '@/services/networkService';

const lineDetailCache = new Map<number, LineDetail>();
const lineDetailInFlight = new Map<number, Promise<LineDetail | null>>();

export function getCachedLineDetail(lineId: number): LineDetail | null {
  return lineDetailCache.get(lineId) ?? null;
}

export function fetchLineDetailCached(lineId: number): Promise<LineDetail | null> {
  const cached = lineDetailCache.get(lineId);
  if (cached) return Promise.resolve(cached);
  const existing = lineDetailInFlight.get(lineId);
  if (existing) return existing;

  const promise = getLine(lineId)
    .then((detail) => {
      lineDetailCache.set(lineId, detail);
      return detail;
    })
    .catch(() => null)
    .finally(() => {
      lineDetailInFlight.delete(lineId);
    });
  lineDetailInFlight.set(lineId, promise);
  return promise;
}

export function useLineDetailCached(lineId: number | null): LineDetail | null {
  const [loaded, setLoaded] = useState<LineDetail | null>(null);
  const cached = lineId !== null ? getCachedLineDetail(lineId) : null;

  useEffect(() => {
    if (lineId === null || getCachedLineDetail(lineId)) return;
    let active = true;
    void fetchLineDetailCached(lineId).then((detail) => {
      if (active && detail) setLoaded(detail);
    });
    return () => {
      active = false;
    };
  }, [lineId]);

  if (lineId === null) return null;
  if (cached) return cached;
  return loaded?.id === lineId ? loaded : null;
}
