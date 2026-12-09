import { api, qs, type Paged } from '@/services/api';

// ---------- resumen ----------

export async function getAdminSummary() {
  const [drivers, vehicles, activeShifts] = await Promise.all([
    api.get<Paged<unknown>>(`/admin/drivers${qs({ pageSize: 1 })}`),
    api.get<Paged<unknown>>(`/admin/vehicles${qs({ pageSize: 1 })}`),
    api.get<Paged<unknown>>(`/admin/shifts${qs({ status: 'IN_PROGRESS', pageSize: 1 })}`),
  ]);
  return {
    drivers: drivers.total,
    vehicles: vehicles.total,
    activeShifts: activeShifts.total,
  };
}

// ---------- monitoreo (ADM-04) ----------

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

export const getLiveVehicles = () =>
  api.get<{ items: LiveVehicle[]; total: number }>('/admin/live');

// ---------- tipos de las listas ----------

export type VehicleStatus =
  | 'OPERATIONAL'
  | 'OPERATIONAL_WITH_OBSERVATIONS'
  | 'MAINTENANCE'
  | 'OUT_OF_SERVICE';
export type ShiftStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'FINISHED' | 'CANCELLED' | 'NOT_PERFORMED';
export type TripStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'FINISHED' | 'CANCELLED';

export interface DriverRow {
  driverId: number;
  rut: string;
  name: string;
  email: string;
  phone: string | null;
  accountStatus: string;
  twoFactorEnabled: boolean;
}

export interface VehicleRow {
  id: number;
  identifier: string;
  licensePlate: string;
  capacity: number;
  linkCode: string;
  status: VehicleStatus;
  isEnabled: boolean;
}

export interface ShiftTrip {
  id: number;
  sequence: number;
  routeId: number;
  scheduledStart: string;
  status: TripStatus;
}

export interface ShiftRow {
  id: number;
  status: ShiftStatus;
  scheduledStart: string;
  scheduledEnd: string;
  vehicle: { id: number; identifier: string; status: VehicleStatus } | null;
  trips: ShiftTrip[];
}

export interface IncidentRow {
  id: number;
  type: 'VEHICLE' | 'ROUTE';
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  status: 'OPEN' | 'REVIEWED' | 'RESOLVED';
  description: string;
  lineCode: string | null;
  reportedAt: string;
}

export interface LineRow {
  id: number;
  code: string;
  name: string;
  status: string;
  statusReason: string | null;
  endpoints: { start: { code: string; name: string }; end: { code: string; name: string } } | null;
}

export interface StopRow {
  id: number;
  code: string;
  name: string;
  latitude: number;
  longitude: number;
}

export interface Metrics {
  trips: {
    planned: number;
    started: number;
    finished: number;
    cancelled: number;
    activeNow: number;
    vehiclesActive: number;
    onTimeRate: number | null;
    averageStartDelayMin: number | null;
  };
  shifts: {
    scheduled: number;
    inProgress: number;
    finished: number;
    cancelled: number;
    notPerformed: number;
  };
  incidents: {
    total: number;
    byStatus: { OPEN: number; REVIEWED: number; RESOLVED: number };
  };
  unregisteredStopsPending: number;
  routeDeviations: number;
}

export interface OperationSettings {
  toleranceMinutes: number;
  staleLocationSeconds: number;
  lostLocationSeconds: number;
  stopPassRadiusM: number;
  minRequestDistanceM: number;
}

// ---------- consultas ----------

export const listDrivers = () => api.get<Paged<DriverRow>>(`/admin/drivers${qs({ pageSize: 50 })}`);
export const listVehicles = () => api.get<Paged<VehicleRow>>(`/admin/vehicles${qs({ pageSize: 50 })}`);
export const listShifts = () => api.get<Paged<ShiftRow>>(`/admin/shifts${qs({ pageSize: 50 })}`);
export const listIncidents = () =>
  api.get<Paged<IncidentRow>>(`/admin/incidents${qs({ pageSize: 50 })}`);
export const getMetrics = () => api.get<Metrics>('/admin/metrics');
export const getOperationSettings = () => api.get<OperationSettings>('/admin/operation-settings');

// /lines y /stops son públicas; se acepta un arreglo directo o { items }.
const asList = <T>(res: T[] | { items: T[] }): T[] => (Array.isArray(res) ? res : res.items);

export const listLines = async () => asList(await api.get<LineRow[] | { items: LineRow[] }>('/lines'));
export const listStops = async () => asList(await api.get<StopRow[] | { items: StopRow[] }>('/stops'));

export * from './drivers';
export * from './vehicles';