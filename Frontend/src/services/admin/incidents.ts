import { api, qs, type Paged } from '@/services/api';

export type IncidentStatus = 'OPEN' | 'REVIEWED' | 'RESOLVED';
export type IncidentType = 'VEHICLE' | 'ROUTE';
export type IncidentSeverity = 'LOW' | 'MEDIUM' | 'HIGH';

export interface AdminIncident {
  id: number;
  type: IncidentType;
  severity: IncidentSeverity;
  description: string;
  photoUrl: string | null;
  status: IncidentStatus;
  adminNote: string | null;
  driverId: number;
  driverName: string | null;
  vehicleId: number;
  vehicleIdentifier: string | null;
  tripId: number | null;
  routeId: number | null;
  lineId: number | null;
  lineCode: string | null;
  reportedAt: string;
  reviewedAt: string | null;
  resolvedAt: string | null;
  driversNotifiedAt: string | null;
  passengersNotifiedAt: string | null;
}

export type NotifyResult = AdminIncident & { notifiedCount: number };

export type IncidentFilter = { status?: IncidentStatus };

export interface UnregisteredStop {
  id: number;
  tripId: number;
  stopOrder: number;
  passStatus: string;
  reviewedBy: number | null;
  reviewedAt: string | null;
  stop: { id: number; code: string; name: string } | null;
  trip: {
    id: number;
    status: string;
    lineId: number | null;
    lineCode: string | null;
    driverId: number | null;
    driverName: string | null;
  } | null;
}

const noteBody = (adminNote?: string) => {
  const note = adminNote?.trim();
  return note ? { adminNote: note } : {};
};

export const listAdminIncidents = (page: number, pageSize: number, filter: IncidentFilter = {}) =>
  api.get<Paged<AdminIncident>>(`/admin/incidents${qs({ page, pageSize, status: filter.status })}`);
export const getIncident = (id: number) => api.get<AdminIncident>(`/admin/incidents/${id}`);

// 409: revisar solo desde OPEN (INCIDENT_NOT_OPEN); los avisos exigen viaje (INCIDENT_WITHOUT_TRIP)
// y otros conductores en curso en el recorrido (NO_DRIVERS_TO_NOTIFY).
export const reviewIncident = (id: number, adminNote?: string) =>
  api.post<AdminIncident>(`/admin/incidents/${id}/review`, noteBody(adminNote));
export const resolveIncident = (id: number, adminNote?: string) =>
  api.post<AdminIncident>(`/admin/incidents/${id}/resolve`, noteBody(adminNote));
export const notifyDrivers = (id: number) =>
  api.post<NotifyResult>(`/admin/incidents/${id}/notify-drivers`);
export const notifyPassengers = (id: number) =>
  api.post<NotifyResult>(`/admin/incidents/${id}/notify-passengers`);

export const listUnregisteredStops = (page: number, pageSize: number) =>
  api.get<Paged<UnregisteredStop>>(`/admin/trip-stops/unregistered${qs({ page, pageSize })}`);
export const reviewUnregisteredStop = (id: number) =>
  api.post<UnregisteredStop>(`/admin/trip-stops/${id}/review`);
