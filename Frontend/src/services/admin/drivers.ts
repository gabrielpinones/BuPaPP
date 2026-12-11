import { api, fetchAllPages, qs, type Paged } from '@/services/api';

export interface DriverRow {
  driverId: number;
  rut: string;
  name: string;
  email: string;
  phone: string | null;
  accountStatus: string;
  twoFactorEnabled: boolean;
}

export interface DriverTrip {
  id: number;
  sequence: number;
  status: string;
  scheduledStart: string;
  actualStart: string | null;
  routeId: number;
  direction: 'OUTBOUND' | 'INBOUND' | null;
  lineCode: string | null;
}

export interface DriverShift {
  id: number;
  status: 'SCHEDULED' | 'IN_PROGRESS';
  scheduledStart: string;
  scheduledEnd: string;
  actualStart: string | null;
  vehicleId: number;
  vehicleIdentifier: string | null;
  trips: DriverTrip[];
}

export type DriverDetail = DriverRow & {
  verifiedAt: string | null;
  createdAt: string;
  shifts: DriverShift[];
};

export interface NewDriver {
  name: string;
  email: string;
  rut: string;
  phone?: string;
}

export interface DriverChanges {
  name?: string;
  rut?: string;
  phone?: string | null;
}

export const listAllDrivers = () =>
  fetchAllPages((page) =>
    api.get<Paged<DriverRow>>(`/admin/drivers${qs({ pageSize: 100, page })}`),
  );

export const getAdminDriver = (id: number) => api.get<DriverDetail>(`/admin/drivers/${id}`);

export const createDriver = (data: NewDriver) => api.post('/admin/drivers', data);

export const updateDriver = (id: number, data: DriverChanges) =>
  api.patch<DriverRow>(`/admin/drivers/${id}`, data);

export const resendActivation = (id: number) => api.post(`/admin/drivers/${id}/resend-activation`);

// Para deshabilitar con turnos programados, el backend pide confirmar con ?force=true.
export interface AccountStatusRecord {
  id: number;
  status: string;
}

export const disableUser = (id: number, force = false) =>
  api.post<AccountStatusRecord & { cancelledShifts: boolean }>(`/admin/users/${id}/disable${qs({ force: force ? 'true' : undefined })}`);

export const enableUser = (id: number) =>
  api.post<AccountStatusRecord>(`/admin/users/${id}/enable`);

export const resetTwoFactor = (id: number) => api.post(`/admin/users/${id}/reset-2fa`);