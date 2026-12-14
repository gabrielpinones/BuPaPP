import type { ReactElement } from 'react';

import AdminNoticesPanel from './AdminNoticesPanel';
import type { AdminNoticeTarget } from './adminNoticeRules';
import DriversPanel from './DriversPanel';
import IncidentsPanel from './IncidentsPanel';
import NetworkPanel from './NetworkPanel';
import SettingsPanel from './SettingsPanel';
import ShiftsPanel from './ShiftsPanel';
import VehiclesPanel from './VehiclesPanel';

// onChanged avisa a AdminView que un alta o cambio puede mover los contadores del resumen.
// focus y onOpenTarget llevan al destino de un aviso; los paneles que no los usan los ignoran.
export type SectionBodyProps = {
  onChanged: () => void;
  focus?: { incidentId?: number };
  onOpenTarget?: (target: AdminNoticeTarget) => void;
};

export const SECTION_BODIES: Record<string, (props: SectionBodyProps) => ReactElement> = {
  notices: AdminNoticesPanel,
  drivers: DriversPanel,
  vehicles: VehiclesPanel,
  shifts: ShiftsPanel,
  network: NetworkPanel,
  incidents: IncidentsPanel,
  settings: SettingsPanel,
};
