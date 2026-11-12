import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SequelizeStorage, Umzug } from 'umzug';

// Migraciones con umzug: sequelize-cli asume CommonJS y choca con
// "type": "module"; umzug corre módulos ES de forma nativa y da up/down
// programático para scripts y pruebas.

const here = path.dirname(fileURLToPath(import.meta.url));
const toGlob = (dir) => dir.split(path.sep).join('/'); // agregado 

export function createMigrator(sequelize) {
  return new Umzug({
    migrations: { glob: toGlob(path.join(here, 'migrations/*.js')) }, // modificado
    context: sequelize.getQueryInterface(),
    storage: new SequelizeStorage({ sequelize, tableName: 'sequelize_migrations' }),
    logger: console,
  });
}

export function createSeeder(sequelize) {
  return new Umzug({
    migrations: { glob: toGlob(path.join(here, 'seeders/*.js')) }, // modificado
    context: sequelize.getQueryInterface(),
    // modelName distinto: SequelizeStorage reutiliza el modelo ya definido en
    // la instancia (isDefined) y sin esto los seeders se registrarían en la
    // misma tabla de las migraciones, colisionando por nombre de archivo.
    storage: new SequelizeStorage({
      sequelize,
      tableName: 'sequelize_seeders',
      modelName: 'SequelizeSeeder',
    }),
    logger: console,
  });
}
