import { Stop } from '../../db/models/index.js';

// Ficha completa del paradero para el panel de administración (migración 013).
// La usan el listado, el alta y la edición de /admin/stops: misma forma en las
// tres respuestas. La consulta pública (módulo RED) mantiene su forma reducida.

export function serializeAdminStop(stop) {
  return {
    id: stop.id,
    code: stop.code,
    name: stop.name,
    latitude: stop.latitude,
    longitude: stop.longitude,
    isActive: stop.isActive,
    sector: stop.sector,
    description: stop.description ?? null,
    address: stop.address ?? null,
    amenities: stop.amenities ?? [],
    accessibility: stop.accessibility ?? null,
    landmark: stop.landmark ?? null,
    imageUrl: stop.imageUrl ?? null,
    createdAt: new Date(stop.createdAt).toISOString(),
  };
}

// Campos opcionales de la ficha: undefined deja el valor como está y null lo borra.
const CATALOG_FIELDS = [
  'sector',
  'description',
  'address',
  'amenities',
  'accessibility',
  'landmark',
  'imageUrl',
];

export function pickCatalogFields(input) {
  return Object.fromEntries(
    CATALOG_FIELDS.filter((field) => input[field] !== undefined).map((field) => [
      field,
      input[field],
    ]),
  );
}

// Todos los paraderos, activos e inactivos, sin paginar: son decenas y el panel
// pagina en el cliente.
export async function listAdminStops() {
  const stops = await Stop.findAll({ order: [['code', 'ASC']] });
  return stops.map(serializeAdminStop);
}
