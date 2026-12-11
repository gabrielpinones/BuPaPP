import { env } from '../../config/env.js';
import { defineStop } from '../models/stop.js';
import { normalizeSearchText } from '../../modules/red/search.service.js';
import { sectorForLatitude } from '../../shared/stopSector.js';
import { seedsDemoData } from './002-demo-data.js';
import { STOP_CATALOG } from './data/stop-catalog.js';

// Ficha de los paraderos de demostración (migración 013) y paraderos nuevos
// hasta completar el catálogo de data/stop-catalog.js. Idempotente y seguro
// sobre bases ya sembradas: busca por código, crea los que faltan y en los
// existentes solo rellena los campos vacíos (no pisa lo que editó el admin, ni
// nombre, coordenadas o sector). Como 002, define el modelo sobre la conexión
// del contexto de umzug.

const FILLABLE = ['description', 'address', 'amenities', 'accessibility', 'landmark', 'imageUrl'];

export async function up({ context: queryInterface }) {
  if (!seedsDemoData(env)) return;
  const Stop = defineStop(queryInterface.sequelize);
  const existing = new Map(
    (await Stop.findAll({ where: { code: STOP_CATALOG.map((entry) => entry.code) } })).map(
      (stop) => [stop.code, stop],
    ),
  );

  for (const entry of STOP_CATALOG) {
    const stop = existing.get(entry.code);
    if (!stop) {
      await Stop.create({
        ...entry,
        searchText: normalizeSearchText(entry.code, entry.name),
        sector: sectorForLatitude(entry.latitude),
      });
      continue;
    }
    const missing = Object.fromEntries(
      FILLABLE.filter((field) => stop[field] == null && entry[field] !== undefined).map((field) => [
        field,
        entry[field],
      ]),
    );
    if (Object.keys(missing).length > 0) await stop.update(missing);
  }
}

export async function down() {
  // Igual que 002: los datos de demostración se conservan.
}
