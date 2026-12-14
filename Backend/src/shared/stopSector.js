import { STOP_SECTOR_LATITUDE } from '../config/constants.js';

// Sector del paradero deducido de la latitud (umbrales en config/constants.js).
export function sectorForLatitude(latitude) {
  if (latitude >= STOP_SECTOR_LATITUDE.NORTH_FROM) return 'NORTE';
  if (latitude < STOP_SECTOR_LATITUDE.SOUTH_BELOW) return 'SUR';
  return 'CENTRO';
}
