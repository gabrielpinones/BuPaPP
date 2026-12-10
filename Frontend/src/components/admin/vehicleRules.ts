import type { VehicleStatus } from '@/services/admin';

// Límites de createVehicle/updateVehicle en Backend/src/modules/adm/schemas.js.
export const IDENTIFIER_MAX = 20;
export const PLATE_MIN = 4;
export const PLATE_MAX = 12;
export const CAPACITY_MAX = 200;

export interface VehicleFormInput {
  identifier: string;
  licensePlate: string;
  capacity: string;
}

export type VehicleFormErrors = Partial<Record<keyof VehicleFormInput, string>>;

// Misma regla que el backend: «bk-dx 42» y «BKDX42» son la misma patente.
export const normalizePlate = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, '');

export function validateVehicleForm(input: VehicleFormInput): VehicleFormErrors {
  const errors: VehicleFormErrors = {};
  const identifier = input.identifier.trim();
  if (identifier.length === 0) errors.identifier = 'Escribe el número interno.';
  else if (identifier.length > IDENTIFIER_MAX)
    errors.identifier = `El número interno admite hasta ${IDENTIFIER_MAX} caracteres.`;

  const plate = input.licensePlate.trim();
  // El backend mide el largo antes de normalizar: «ab-c» pasaría y quedaría guardada como «ABC».
  if (plate.length > PLATE_MAX || normalizePlate(plate).length < PLATE_MIN)
    errors.licensePlate = `La patente debe tener entre ${PLATE_MIN} y ${PLATE_MAX} caracteres.`;

  const capacity = input.capacity.trim();
  if (!/^\d+$/.test(capacity) || Number(capacity) < 1 || Number(capacity) > CAPACITY_MAX)
    errors.capacity = `La capacidad debe ser un número entero entre 1 y ${CAPACITY_MAX}.`;

  return errors;
}

export type StatusAction = 'MAINTENANCE' | 'OPERATIONAL';

// C59: el admin pone en mantenimiento desde cualquier otro estado y devuelve a
// operativo solo desde mantenimiento o fuera de servicio.
export function statusActions(status: VehicleStatus): StatusAction[] {
  const actions: StatusAction[] = [];
  if (status !== 'MAINTENANCE') actions.push('MAINTENANCE');
  if (status === 'MAINTENANCE' || status === 'OUT_OF_SERVICE') actions.push('OPERATIONAL');
  return actions;
}
