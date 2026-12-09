import { api, qs } from '@/services/api';

export interface NewVehicle {
  identifier: string;
  licensePlate: string;
  capacity: number;
}

export interface VehicleChanges {
  identifier?: string;
  licensePlate?: string;
  capacity?: number;
  isEnabled?: boolean;
}

export const createVehicle = (data: NewVehicle) => api.post('/admin/vehicles', data);

// Deshabilitar con turnos programados pide confirmar con ?force=true.
export const updateVehicle = (id: number, data: VehicleChanges, force = false) =>
  api.patch(`/admin/vehicles/${id}${qs({ force: force ? 'true' : undefined })}`, data);

export const regenerateLinkCode = (id: number) =>
  api.post(`/admin/vehicles/${id}/regenerate-link-code`);

// El administrador solo puede pasar a mantenimiento o devolver a operativo.
export const changeVehicleStatus = (
  id: number,
  status: 'MAINTENANCE' | 'OPERATIONAL',
  reason: string,
) => api.post(`/admin/vehicles/${id}/status`, { status, reason });