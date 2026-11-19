import { api } from './api';
import type { RouteDirection } from './networkService';

export interface LiveVehicleLine {
  id: number;
  code: string;
  name: string;
}

export interface LiveVehicle {
  tripId: number;
  line: LiveVehicleLine | null;
  direction: RouteDirection | null;
  vehicleIdentifier: string | null;
  latitude: number | null;
  longitude: number | null;
  at: string | null;
  stale: boolean;
  signalLost: boolean;
}

export interface LineLiveResponse {
  line: LiveVehicleLine & { color: string };
  vehicles: LiveVehicle[];
}

export interface AdminLiveResponse {
  items: LiveVehicle[];
  total: number;
}

// Vehículos en curso de una línea visibles para pasajeros e invitados (RED-03).
export function getLineLive(lineId: number) {
  return api.get<LineLiveResponse>(`/lines/${lineId}/live`);
}

// Monitoreo global de la operación en curso: ruta exclusiva de ADMIN (ADM-04).
export function getAdminLive() {
  return api.get<AdminLiveResponse>('/admin/live');
}
