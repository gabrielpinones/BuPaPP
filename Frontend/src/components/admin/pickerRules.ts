import type { VehicleRow } from '@/services/admin';
import type { DriverRow } from '@/services/admin/drivers';

import { VEHICLE_STATUS } from './labels.ts';

export interface PickerOption {
  id: number;
  label: string;
}

// El backend rechaza asignar vehículos en mantención o fuera de servicio.
const ASSIGNABLE = ['OPERATIONAL', 'OPERATIONAL_WITH_OBSERVATIONS'];

export function driverOptions(rows: DriverRow[], selected: number | null): PickerOption[] {
  return rows
    .filter((d) => d.accountStatus !== 'DISABLED' || d.driverId === selected)
    .map((d) => ({
      id: d.driverId,
      label: d.accountStatus === 'DISABLED' ? `${d.name} · deshabilitado` : d.name,
      name: d.name,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
    .map(({ id, label }) => ({ id, label }));
}

export function vehicleOptions(
  rows: VehicleRow[],
  selected: number | null,
  exclude?: number,
): PickerOption[] {
  return rows
    .filter((v) => v.id !== exclude && (ASSIGNABLE.includes(v.status) || v.id === selected))
    .map((v) => {
      const base = `${v.identifier} · ${v.licensePlate}`;
      const assignable = ASSIGNABLE.includes(v.status);
      return {
        id: v.id,
        label: assignable ? base : `${base} · ${VEHICLE_STATUS[v.status] ?? v.status}`,
      };
    });
}
