import type { IncidentPhoto, Shift, Trip, VehicleStatus } from '@/services/driverService';

export const STATUS_LABEL: Record<VehicleStatus, string> = {
  OPERATIONAL: 'Operativo',
  OPERATIONAL_WITH_OBSERVATIONS: 'Con observaciones',
  OUT_OF_SERVICE: 'Fuera de servicio',
  MAINTENANCE: 'En mantenimiento',
};

// El backend rechaza iniciar turno con vehículo fuera de servicio (409 VEHICLE_NOT_OPERATIONAL).
const AT_START: VehicleStatus[] = ['OPERATIONAL', 'OPERATIONAL_WITH_OBSERVATIONS'];
const DURING: VehicleStatus[] = ['OPERATIONAL_WITH_OBSERVATIONS', 'OUT_OF_SERVICE'];

const MIN_NOTE_LENGTH = 10;

export type IncidentType = 'VEHICLE' | 'ROUTE';
export type IncidentSeverity = 'LOW' | 'MEDIUM' | 'HIGH';

export interface IncidentDraft {
  type: IncidentType;
  severity: IncidentSeverity;
  description: string;
  photo: IncidentPhoto | null;
}

export const INITIAL_INCIDENT: IncidentDraft = {
  type: 'VEHICLE',
  severity: 'LOW',
  description: '',
  photo: null,
};

export const hhmm = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }) : '--:--';

export const findTripInProgress = (trips: Trip[]) => trips.find((t) => t.status === 'IN_PROGRESS');

export const findNextTrip = (trips: Trip[]) => trips.find((t) => t.status === 'SCHEDULED');

export const statusOptions = (shiftStatus: Shift['status'] | undefined) =>
  shiftStatus === 'SCHEDULED' ? AT_START : DURING;

/** El borrador solo vale si está entre las opciones de la etapa; si no, la primera. */
export const resolveStatus = (options: VehicleStatus[], draft: VehicleStatus) =>
  options.includes(draft) ? draft : options[0];

export const needsNote = (status: VehicleStatus) => status !== 'OPERATIONAL';

export const isNoteValid = (status: VehicleStatus, note: string) =>
  !needsNote(status) || note.trim().length >= MIN_NOTE_LENGTH;
