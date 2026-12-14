import { Route, RouteStop, Stop } from '../../db/models/index.js';
import { AppError, ConflictError, NotFoundError } from '../../shared/errors.js';
import { normalizeSearchText } from '../red/search.service.js';
import { sectorForLatitude } from '../../shared/stopSector.js';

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

// Sin sector, se deduce de la latitud; el resto de la ficha es opcional (la app
// móvil crea paraderos sin ella).
export async function createStop({ code, name, latitude, longitude, ...catalog }) {
  const taken = await Stop.findOne({ where: { code } });
  if (taken) throw new ConflictError('Ya existe un paradero con ese código');
  const stop = await Stop.create({
    code,
    name,
    latitude,
    longitude,
    searchText: normalizeSearchText(code, name),
    sector: sectorForLatitude(latitude),
    ...pickCatalogFields(catalog),
  });
  return serializeAdminStop(stop);
}

export async function updateStop(stopId, { name, latitude, longitude, isActive, ...catalog }) {
  const stop = await Stop.findByPk(stopId);
  if (!stop) throw new NotFoundError('El paradero no existe');
  // C66: un paradero solo se desactiva si no está en recorridos activos.
  if (isActive === false && stop.isActive) {
    const activeRouteStops = await RouteStop.findAll({
      where: { stopId: stop.id },
      include: [{ model: Route, required: true, where: { isActive: true }, attributes: ['id'] }],
    });
    if (activeRouteStops.length > 0) {
      throw new AppError(
        409,
        'STOP_IN_ACTIVE_ROUTES',
        'El paradero está en recorridos activos; sácalo de ellos antes de desactivarlo (C66)',
        {
          affected: activeRouteStops.map((routeStop) => ({
            routeStopId: routeStop.id,
            routeId: routeStop.routeId,
          })),
        },
      );
    }
  }
  const nextName = name ?? stop.name;
  await stop.update({
    name: nextName,
    ...(nextName !== stop.name && { searchText: normalizeSearchText(stop.code, nextName) }),
    latitude: latitude ?? stop.latitude,
    longitude: longitude ?? stop.longitude,
    isActive: isActive ?? stop.isActive,
    ...(latitude !== undefined &&
      catalog.sector === undefined && {
        sector: sectorForLatitude(latitude),
      }),
    ...pickCatalogFields(catalog),
  });
  return serializeAdminStop(stop);
}

// C69: solo se elimina lo que nunca se usó.
export async function deleteStop(stopId) {
  const stop = await Stop.findByPk(stopId);
  if (!stop) throw new NotFoundError('El paradero no existe');
  const uses = await RouteStop.count({ where: { stopId: stop.id } });
  if (uses > 0) {
    throw new AppError(
      409,
      'IN_USE',
      'El paradero está usado en recorridos; solo se desactiva (C69)',
      {
        routeStops: uses,
      },
    );
  }
  await stop.destroy();
  return { deleted: true };
}
