import { Platform } from 'react-native';

import { api } from './api';
import type { LocationPayload } from './driverGpsBuffer';

export type VehicleStatus =
  | 'OPERATIONAL'
  | 'OPERATIONAL_WITH_OBSERVATIONS'
  | 'OUT_OF_SERVICE'
  | 'MAINTENANCE';

export type TripStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'FINISHED' | 'CANCELLED';

export interface Trip {
  id: number;
  sequence: number;
  routeId: number;
  scheduledStart: string;
  actualStart: string | null;
  actualEnd: string | null;
  status: TripStatus;
}

export interface Shift {
  id: number;
  status: 'SCHEDULED' | 'IN_PROGRESS' | 'FINISHED' | 'CANCELLED' | 'NOT_PERFORMED';
  scheduledStart: string;
  scheduledEnd: string;
  actualStart: string | null;
  actualEnd: string | null;
  vehicle: { id: number; identifier: string; status: VehicleStatus } | null;
  trips: Trip[];
  // Solo viene en el detalle (GET /driver/shifts/:id).
  justification?: string | null;
}

interface Paged<T> {
  items: T[];
}

// Turno en curso; si no hay, el siguiente programado.
export async function getCurrentShift(): Promise<Shift | null> {
  const active = await api.get<Paged<Shift>>('/driver/shifts?status=IN_PROGRESS');
  if (active.items.length > 0) return active.items[0];

  const scheduled = await api.get<Paged<Shift>>('/driver/shifts?status=SCHEDULED');
  if (scheduled.items.length === 0) return null;
  // La lista viene de más nuevo a más antiguo: el próximo turno es el último.
  return scheduled.items[scheduled.items.length - 1];
}

// Turnos cerrados, del más nuevo al más antiguo: la justificación se edita hasta 24 h después (C63).
export async function getFinishedShifts(): Promise<Shift[]> {
  const page = await api.get<Paged<Shift>>('/driver/shifts?status=FINISHED&pageSize=10');
  return page.items;
}

export const getShiftDetail = (shiftId: number) => api.get<Shift>(`/driver/shifts/${shiftId}`);

export const setJustification = (shiftId: number, justification: string) =>
  api.put(`/driver/shifts/${shiftId}/justification`, { justification });

export interface LocationsResult {
  received: number;
  accepted: number;
  discardedAccuracy: number;
  discardedFuture: number;
}

export const postLocations = (tripId: number, locations: LocationPayload[]) =>
  api.post<LocationsResult>(`/driver/trips/${tripId}/locations`, { locations }, { timeoutMs: 15_000 });

export const startShift = (shiftId: number, vehicleStatus: VehicleStatus, reason?: string) =>
  api.post(`/driver/shifts/${shiftId}/start`, { vehicleStatus, reason });

export const finishShift = (shiftId: number) => api.post(`/driver/shifts/${shiftId}/finish`);

export const setVehicleStatus = (shiftId: number, status: VehicleStatus, reason: string) =>
  api.post(`/driver/shifts/${shiftId}/vehicle-status`, { status, reason });

export const startTrip = (tripId: number) => api.post(`/driver/trips/${tripId}/start`);

export const finishTrip = (tripId: number, reasonNote?: string) =>
  api.post(`/driver/trips/${tripId}/finish`, { reasonNote });

export interface IncidentPhoto {
  uri: string;
  mimeType?: string | null;
  fileName?: string | null;
}

// Envía la incidencia como multipart/form-data (JPG/PNG opcional, máx. 5 MB en el backend).
export async function reportIncident(data: {
  type: 'VEHICLE' | 'ROUTE';
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  description: string;
  photo?: IncidentPhoto;
}) {
  const form = new FormData();
  form.append('type', data.type);
  form.append('severity', data.severity);
  form.append('description', data.description);

  if (data.photo) {
    const type = data.photo.mimeType || 'image/jpeg';
    const ext = type === 'image/png' ? 'png' : 'jpg';
    const name = data.photo.fileName || `incidencia.${ext}`;

    if (Platform.OS === 'web') {
      const blob = await (await fetch(data.photo.uri)).blob();
      form.append('photo', blob, name);
    } else {
      form.append('photo', { uri: data.photo.uri, name, type } as unknown as Blob);
    }
  }

  return api.upload('/driver/incidents', form);
}