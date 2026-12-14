import { api, qs, type Paged } from '@/services/api';

import type { VehicleRow, VehicleStatus } from './index';

export interface NewVehicle {
  identifier: string;
  licensePlate: string;
  capacity: number;
}

export type VehicleChanges = Partial<NewVehicle>;

export interface StatusChange {
  id: number;
  fromStatus: VehicleStatus;
  toStatus: VehicleStatus;
  reason: string | null;
  changedAt: string;
  shiftId: number | null;
  changedBy: { id: number; name: string; role: string };
}

export const createVehicle = (data: NewVehicle) => api.post<VehicleRow>('/admin/vehicles', data);

export const updateVehicle = (id: number, changes: VehicleChanges) =>
  api.patch<VehicleRow>(`/admin/vehicles/${id}`, changes);

// Con turnos programados el backend pide confirmar con ?force=true, que los cancela (C71).
export const setVehicleEnabled = (id: number, isEnabled: boolean, force = false) =>
  api.patch<VehicleRow>(`/admin/vehicles/${id}${qs({ force: force ? 'true' : undefined })}`, {
    isEnabled,
  });

export const setVehicleStatus = (id: number, status: 'MAINTENANCE' | 'OPERATIONAL', reason?: string) =>
  api.post<VehicleRow>(`/admin/vehicles/${id}/status`, { status, reason });

export const regenerateLinkCode = (id: number) =>
  api.post<VehicleRow>(`/admin/vehicles/${id}/regenerate-link-code`);

export const listStatusChanges = (id: number, page: number, pageSize = 10) =>
  api.get<Paged<StatusChange>>(`/admin/vehicles/${id}/status-changes${qs({ page, pageSize })}`);
