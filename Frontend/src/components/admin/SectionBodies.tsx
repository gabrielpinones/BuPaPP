import type { ReactElement } from 'react';

import DriversPanel from './DriversPanel';
import IncidentsPanel from './IncidentsPanel';
import NetworkPanel from './NetworkPanel';
import SettingsPanel from './SettingsPanel';
import ShiftsPanel from './ShiftsPanel';
import VehiclesPanel from './VehiclesPanel';

// onChanged avisa a AdminView que un alta o cambio puede mover los contadores del resumen.
export type SectionBodyProps = { onChanged: () => void };

export const SECTION_BODIES: Record<string, (props: SectionBodyProps) => ReactElement> = {
  drivers: DriversPanel,
  vehicles: VehiclesPanel,
  shifts: ShiftsPanel,
  network: NetworkPanel,
  incidents: IncidentsPanel,
  settings: SettingsPanel,
};
