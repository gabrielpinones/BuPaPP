import { Platform } from 'react-native';

import { api } from './api';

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
  vehicle: { id: number; identifier: string; status: VehicleStatus } | null;
  trips: Trip[];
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
<<<<<<< HEAD
export interface IncidentPhoto {
  uri: string;
  mimeType?: string | null;
}

async function appendPhoto(form: FormData, photo: IncidentPhoto) {
  const type = photo.mimeType ?? 'image/jpeg';
  const name = type === 'image/png' ? 'incidencia.png' : 'incidencia.jpg';
  if (Platform.OS === 'web') {
    const blob = await (await fetch(photo.uri)).blob();
    form.append('photo', blob, name);
  } else {
    form.append('photo', { uri: photo.uri, name, type } as unknown as Blob);
  }
}

// C61: la incidencia viaja como multipart (campos de texto y foto opcional JPG/PNG de hasta 5 MB).
=======
>>>>>>> origin/front/pasajero
export async function reportIncident(data: {
  type: 'VEHICLE' | 'ROUTE';
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  description: string;
<<<<<<< HEAD
  photo?: IncidentPhoto | null;
=======
  photo?: IncidentPhoto;
>>>>>>> origin/front/pasajero
}) {
  const form = new FormData();
  form.append('type', data.type);
  form.append('severity', data.severity);
  form.append('description', data.description);
<<<<<<< HEAD
  if (data.photo) await appendPhoto(form, data.photo);
=======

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

>>>>>>> origin/front/pasajero
  return api.upload('/driver/incidents', form);
}