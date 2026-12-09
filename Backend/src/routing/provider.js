import { env } from '../config/env.js';
import { AppError } from '../shared/errors.js';

// RoutingProvider con OpenRouteService (C35): calcula el trazado por las
// calles de un recorrido a partir de sus paraderos ordenados y devuelve
// geometría GeoJSON, distancia y duración. El plan gratuito alcanza porque
// solo se consulta al guardar o recalcular un recorrido. Sin ORS_API_KEY el
// proveedor reporta no configurado (la geometría queda PENDING).

<<<<<<< HEAD
const DEFAULT_BASE_URL = 'https://api.openrouteservice.org';
=======
// api.openrouteservice.org responde 410 desde 2026-11-24; el servicio migró a HeiGIT.
const DEFAULT_BASE_URL = 'https://api.heigit.org/openrouteservice';
>>>>>>> origin/front/pasajero

export class RoutingProvider {
  constructor({ apiKey = env.ORS_API_KEY, baseUrl = DEFAULT_BASE_URL, fetchImpl = fetch } = {}) {
    this.apiKey = apiKey ?? null;
    this.baseUrl = baseUrl;
    this.fetch = fetchImpl;
  }

  async directions(waypoints) {
    if (!this.apiKey) {
      throw new AppError(503, 'ORS_NOT_CONFIGURED', 'El proveedor de rutas no está configurado');
    }
    const response = await this.fetch(`${this.baseUrl}/v2/directions/driving-car/geojson`, {
      method: 'POST',
      headers: {
        Authorization: this.apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/geo+json',
      },
      body: JSON.stringify({ coordinates: waypoints }),
    });
    if (!response.ok) {
      throw new AppError(
        502,
        'ROUTING_PROVIDER_ERROR',
        'El proveedor de rutas no respondió correctamente',
      );
    }
    const data = await response.json();
    const feature = data?.features?.[0];
    if (!feature?.geometry || !feature?.properties?.summary) {
      throw new AppError(
        502,
        'ROUTING_PROVIDER_ERROR',
        'La respuesta del proveedor de rutas no tiene el formato esperado',
      );
    }
    return {
      geometry: feature.geometry,
      distanceM: Math.round(feature.properties.summary.distance),
      estimatedDurationS: Math.round(feature.properties.summary.duration),
    };
  }
}

let provider;
export function getRoutingProvider() {
  if (!provider) provider = new RoutingProvider({});
  return provider;
}

// Reemplaza el proveedor (lo usan las pruebas).
export function setRoutingProvider(instance) {
  provider = instance;
}
