import { ApiError } from '@/services/api';

export type ErrorTarget = 'línea' | 'paradero' | 'favorito' | 'favoritos';

const NOT_FOUND: Record<ErrorTarget, string> = {
  línea: 'Esa línea ya no existe. Elige otra en la lista de líneas.',
  paradero: 'Ese paradero ya no existe. Busca otro en el mapa.',
  favorito: 'No se pudo guardar: ya no existe. Actualiza la lista.',
  favoritos: 'No pudimos cargar tus favoritos. Intenta de nuevo.',
};

const FALLBACK: Record<ErrorTarget, string> = {
  línea: 'No pudimos cargar la línea. Intenta de nuevo.',
  paradero: 'No pudimos cargar el paradero. Intenta de nuevo.',
  favorito: 'No se pudo guardar el cambio. Intenta de nuevo.',
  favoritos: 'No pudimos cargar tus favoritos. Intenta de nuevo.',
};

const OFFLINE = 'No pudimos conectarnos. Revisa tu conexión e intenta de nuevo.';

/** Convierte un error de la API en un mensaje que dice qué pasó y cómo seguir. */
export function messageFor(error: unknown, target: ErrorTarget): string {
  if (error instanceof ApiError) {
    if (error.status === 404) return NOT_FOUND[target];
    if (error.status === 403) return 'Los favoritos necesitan una cuenta.';
    if (error.status === 0 || error.status >= 500) return OFFLINE;
    return FALLBACK[target];
  }
  if (error instanceof TypeError) return OFFLINE;
  return 'Algo salió mal. Intenta de nuevo.';
}

export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

/** Mensaje del propio error si lo trae; si no, el texto de respaldo. */
export function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
