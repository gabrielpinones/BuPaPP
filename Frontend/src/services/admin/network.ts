import { api, qs } from '@/services/api';
import type {
  GeometryStatus,
  LineDetail,
  LineSummary,
  RouteDirection,
  RouteGeometry,
  RouteSchedule,
  Stop,
} from '@/services/networkService';

export type LineStatus = 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';

// Las lecturas del admin incluyen las líneas desactivadas.
export type AdminLine = Omit<LineSummary, 'status'> & { status: LineStatus };
export type AdminLineDetail = Omit<LineDetail, 'status'> & { status: LineStatus };
export type AdminStop = Stop & { isActive: boolean };

// Lo que responden las rutas de escritura (lineSummary, stopSummary y routeSummary del backend).
export interface LineRecord {
  id: number;
  code: string;
  name: string;
  color: string;
  status: LineStatus;
  statusReason: string | null;
  expectedResumeAt: string | null;
}

// Suspender y reactivar responden sin nombre ni color (summarize de red/lines.service.js).
export type LineStatusRecord = Omit<LineRecord, 'name' | 'color'>;

export interface RouteRecord {
  id: number;
  lineId: number;
  direction: RouteDirection;
  isActive: boolean;
  geometryStatus: GeometryStatus;
  geometry: RouteGeometry | null;
  distanceM: number | null;
  estimatedDurationS: number | null;
  stops: { stopOrder: number; stopId: number }[];
  schedules: RouteSchedule[];
}

export interface NewLine {
  code: string;
  name: string;
  color: string;
}
export type LineChanges = Partial<Omit<NewLine, 'code'>>;

export interface LineSuspension {
  reason: string;
  expectedResumeAt?: string;
}

export interface NewStop {
  code: string;
  name: string;
  latitude: number;
  longitude: number;
}
export type StopChanges = Partial<Omit<NewStop, 'code'>> & { isActive?: boolean };

export interface NewRoute {
  lineId: number;
  direction: RouteDirection;
  stops: { stopId: number }[];
  schedules: RouteSchedule[];
}
export type RouteChanges = Partial<Pick<NewRoute, 'stops' | 'schedules'>>;

const forceQuery = (force: boolean) => qs({ force: force ? 'true' : undefined });

export const listAdminLines = () => api.get<AdminLine[]>('/admin/lines');
export const getAdminLine = (id: number) => api.get<AdminLineDetail>(`/admin/lines/${id}`);
export const listAdminStops = () => api.get<AdminStop[]>('/admin/stops');

export const createLine = (data: NewLine) => api.post<LineRecord>('/admin/lines', data);
export const updateLine = (id: number, changes: LineChanges) =>
  api.patch<LineRecord>(`/admin/lines/${id}`, changes);
export const suspendLine = (id: number, data: LineSuspension) =>
  api.post<LineStatusRecord>(`/admin/lines/${id}/suspend`, data);
export const reactivateLine = (id: number) =>
  api.post<LineStatusRecord>(`/admin/lines/${id}/reactivate`);
// Con viajes programados el backend responde 409 LINE_HAS_FUTURE_TRIPS; force los cancela (C66).
export const deactivateLine = (id: number, force = false) =>
  api.post<LineRecord>(`/admin/lines/${id}/deactivate${forceQuery(force)}`);
export const deleteLine = (id: number) => api.delete<{ deleted: true }>(`/admin/lines/${id}`);

export const createStop = (data: NewStop) => api.post<AdminStop>('/admin/stops', data);
export const updateStop = (id: number, changes: StopChanges) =>
  api.patch<AdminStop>(`/admin/stops/${id}`, changes);
export const deleteStop = (id: number) => api.delete<{ deleted: true }>(`/admin/stops/${id}`);

export const createRoute = (data: NewRoute) => api.post<RouteRecord>('/admin/routes', data);
export const updateRoute = (id: number, changes: RouteChanges) =>
  api.put<RouteRecord>(`/admin/routes/${id}`, changes);
export const recalculateRoute = (id: number) =>
  api.post<Omit<RouteRecord, 'isActive' | 'stops' | 'schedules'>>(`/admin/routes/${id}/recalculate`);
export const reactivateRoute = (id: number) => api.post<RouteRecord>(`/admin/routes/${id}/reactivate`);
// Igual que la línea: 409 ROUTE_HAS_FUTURE_TRIPS y confirmación con force.
export const deactivateRoute = (id: number, force = false) =>
  api.post<RouteRecord>(`/admin/routes/${id}/deactivate${forceQuery(force)}`);
export const deleteRoute = (id: number) => api.delete<{ deleted: true }>(`/admin/routes/${id}`);
