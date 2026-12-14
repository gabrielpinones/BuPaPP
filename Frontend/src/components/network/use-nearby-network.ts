import { useEffect, useState } from 'react';

import { DEFAULT_CENTER } from '@/components/map/types';
import { errorMessage } from '@/components/network/errors';
import { getLines, getStops, type LineSummary, type Stop } from '@/services/networkService';

const NEARBY_STOPS_RADIUS_M = 3000;

/**
 * Paraderos a 3 km del centro por defecto y catálogo de líneas, cargados una vez.
 * `defaultLineId` propone la primera línea en servicio (o la primera de la lista).
 */
export function useNearbyNetwork() {
  const [stops, setStops] = useState<Stop[]>([]);
  const [lines, setLines] = useState<LineSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadNetwork() {
      const [stopsResult, linesResult] = await Promise.allSettled([
        getStops({ near: DEFAULT_CENTER, radiusM: NEARBY_STOPS_RADIUS_M }),
        getLines(),
      ]);

      if (!active) return;

      const errors: string[] = [];

      if (stopsResult.status === 'fulfilled') {
        setStops(stopsResult.value);
      } else {
        errors.push(errorMessage(stopsResult.reason, 'No se pudieron cargar los paraderos cercanos.'));
      }

      if (linesResult.status === 'fulfilled') {
        setLines(linesResult.value);
      } else {
        errors.push(errorMessage(linesResult.reason, 'No se pudieron cargar las líneas.'));
      }

      setError(errors.length > 0 ? Array.from(new Set(errors)).join(' ') : null);
      setLoading(false);
    }

    void loadNetwork();

    return () => {
      active = false;
    };
  }, []);

  const defaultLineId = (lines.find((line) => line.inServiceNow) ?? lines[0])?.id ?? null;

  return { stops, lines, loading, error, defaultLineId };
}
