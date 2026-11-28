import { ValidationError } from './errors.js';

// Id numérico de una ruta (/lines/:id). Number.parseInt('abc') da NaN y una
// consulta con NaN revienta en la base (500); aquí solo se aceptan dígitos
// que caben en un entero seguro, y todo lo demás es un 400.
export function parseId(value) {
  const id = /^\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(id)) {
    throw new ValidationError('El identificador de la URL no es válido');
  }
  return id;
}
