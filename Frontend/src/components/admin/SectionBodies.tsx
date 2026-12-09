import type { ReactElement } from 'react';

import DriversPanel from './DriversPanel';
import IncidentsPanel from './IncidentsPanel';
import NetworkPanel from './NetworkPanel';
import SettingsPanel from './SettingsPanel';
import ShiftsPanel from './ShiftsPanel';
import VehiclesPanel from './VehiclesPanel';

export const SECTION_BODIES: Record<string, () => ReactElement> = {
  drivers: DriversPanel,
  vehicles: VehiclesPanel,
  shifts: ShiftsPanel,
  network: NetworkPanel,
  incidents: IncidentsPanel,
  settings: SettingsPanel,
};
