import { api, qs } from './api';

export type StopRef = { code: string; name: string } | null;

export type RouteDirection = 'OUTBOUND' | 'INBOUND';

export type GeometryStatus = 'PENDING' | 'READY' | 'FAILED';

export interface RouteGeometry {
  type: 'LineString';
  coordinates: [number, number][];
}

export interface RouteSchedule {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export interface Stop {
  id: number;
  code: string;
  name: string;
  latitude: number;
  longitude: number;
  distanceM?: number;
  isActive?: boolean;
}

export interface RouteStopEntry {
  stopOrder: number;
  stop: (Stop & { isActive: boolean }) | null;
}

export interface LineRoute {
  id: number;
  direction: RouteDirection;
  isActive: boolean;
  geometryStatus: GeometryStatus;
  geometry: RouteGeometry | null;
  distanceM: number | null;
  estimatedDurationS: number | null;
  schedules: RouteSchedule[];
  stops: RouteStopEntry[];
}

export type LineSummary = {
  id: number;
  code: string;
  name: string;
  color: string;
  status: 'ACTIVE' | 'SUSPENDED';
  statusReason: string | null;
  expectedResumeAt: string | null;
  inServiceNow: boolean;
  endpoints: { start: StopRef; end: StopRef };
};

export interface LineDetail {
  id: number;
  code: string;
  name: string;
  color: string;
  status: 'ACTIVE' | 'SUSPENDED';
  statusReason: string | null;
  expectedResumeAt: string | null;
  inServiceNow: boolean;
  routes: LineRoute[];
}

export interface GetStopsParams {
  near?: { lat: number; lng: number };
  radiusM?: number;
  bbox?: [number, number, number, number];
  q?: string;
}

export interface SearchLineResult {
  id: number;
  code: string;
  name: string;
  color: string;
  status: 'ACTIVE' | 'SUSPENDED';
  statusReason: string | null;
}

export interface NetworkSearchResult {
  lines: SearchLineResult[];
  stops: Stop[];
}

export const getLines = () => api.get<LineSummary[]>('/lines');

export const getLine = (id: number) => api.get<LineDetail>(`/lines/${id}`);

// En el backend near usa 'lat,lon' y bbox usa 'minLon,minLat,maxLon,maxLat' (red/schemas.js).
export function getStops(params: GetStopsParams = {}) {
  const query = qs({
    near: params.near ? `${params.near.lat},${params.near.lng}` : undefined,
    radiusM: params.radiusM,
    bbox: params.bbox ? params.bbox.join(',') : undefined,
    q: params.q,
  });
  return api.get<Stop[]>(`/stops${query}`);
}

export function searchNetwork(q: string) {
  return api.get<NetworkSearchResult>(`/search${qs({ q })}`);
}
