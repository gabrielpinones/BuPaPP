import { api, qs, type Paged } from '@/services/api';

import type { ShiftStatus, TripStatus, VehicleStatus } from './index';

// Como serializeTripBrief y serializeAdminShift del backend.
export interface TripBrief {
  id: number;
  sequence: number;
  routeId: number;
  scheduledStart: string;
  actualStart: string | null;
  actualEnd: string | null;
  status: TripStatus;
  cancelReason: string | null;
}

export interface AdminShift {
  id: number;
  status: ShiftStatus;
  scheduledStart: string;
  scheduledEnd: string;
  actualStart: string | null;
  actualEnd: string | null;
  driver: { id: number; name: string };
  vehicle: { id: number; identifier: string; status: VehicleStatus } | null;
  trips: TripBrief[];
}

export interface NewShift {
  driverId: number;
  vehicleId: number;
  scheduledStart: string;
  scheduledEnd: string;
}

export type ShiftChanges = Partial<NewShift>;

export interface NewTrip {
  routeId: number;
  scheduledStart: string;
  sequence?: number;
}

export type TripChanges = Partial<NewTrip>;

export const listShifts = (page: number, status?: ShiftStatus, pageSize = 20) =>
  api.get<Paged<AdminShift>>(`/admin/shifts${qs({ page, pageSize, status })}`);

export const getShift = (id: number) => api.get<AdminShift>(`/admin/shifts/${id}`);

export const createShift = (data: NewShift) => api.post<AdminShift>('/admin/shifts', data);

export const updateShift = (id: number, changes: ShiftChanges) =>
  api.put<AdminShift>(`/admin/shifts/${id}`, changes);

export const cancelShift = (id: number) => api.post<AdminShift>(`/admin/shifts/${id}/cancel`);

export const reassignVehicle = (id: number, vehicleId: number) =>
  api.post<AdminShift>(`/admin/shifts/${id}/vehicle`, { vehicleId });

// Las tres rutas de viajes responden el viaje, no el turno.
export const addTrip = (shiftId: number, data: NewTrip) =>
  api.post<TripBrief>(`/admin/shifts/${shiftId}/trips`, data);

export const updateTrip = (id: number, changes: TripChanges) =>
  api.put<TripBrief>(`/admin/trips/${id}`, changes);

export const cancelTrip = (id: number) => api.post<TripBrief>(`/admin/trips/${id}/cancel`);
