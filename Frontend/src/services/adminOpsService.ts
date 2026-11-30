import { api } from './api';

interface Paged {
  total: number;
}

// Las listas del backend devuelven { items, total, page, pageSize }.
// Con pageSize=1 solo se pide el total.
export async function getAdminSummary() {
  const [drivers, vehicles, activeShifts] = await Promise.all([
    api.get<Paged>('/admin/drivers?pageSize=1'),
    api.get<Paged>('/admin/vehicles?pageSize=1'),
    api.get<Paged>('/admin/shifts?status=IN_PROGRESS&pageSize=1'),
  ]);
  return {
    drivers: drivers.total,
    vehicles: vehicles.total,
    activeShifts: activeShifts.total,
  };
}

export interface LiveVehicle {
  tripId: number;
  line: { id: number; code: string; name: string };
  direction: 'OUTBOUND' | 'INBOUND';
  vehicleIdentifier: string;
  latitude: number;
  longitude: number;
  at: string;
  stale: boolean;
  signalLost: boolean;
}

// ADM-04: vehículos con viaje en curso y su última ubicación.
export const getLiveVehicles = () =>
  api.get<{ items: LiveVehicle[]; total: number }>('/admin/live');