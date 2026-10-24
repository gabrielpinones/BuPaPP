import fs from 'node:fs';
import path from 'node:path';
import { Sequelize } from 'sequelize';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

// Conexión Sequelize sin dependencias del dialecto: SQLite en desarrollo y
// PostgreSQL cambiando solo DB_DIALECT + DATABASE_URL (RNF-08, RNF-15).
export function createSequelize() {
  const base = {
    logging: (msg) => logger.debug(msg),
    define: { underscored: true },
  };

  if (env.DB_DIALECT === 'postgres') {
    // Dialecto explícito: no depende del esquema de la URL (postgres:// o postgresql://).
    return new Sequelize(env.DATABASE_URL, { ...base, dialect: 'postgres' });
  }

  // SQLite: pool de una sola conexión para que los PRAGMA (WAL, claves
  // foráneas) apliquen de forma determinista a todas las consultas.
  // SQLite tiene un solo escritor de todas formas (ver README).
  const storage = env.DB_STORAGE;
  if (storage !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(storage)), { recursive: true });
  }
  return new Sequelize({
    ...base,
    dialect: 'sqlite',
    storage,
    pool: { max: 1 },
  });
}

export const sequelize = createSequelize();

// PRAGMA de SQLite exigidos por las convenciones: modo WAL y claves foráneas
// activas. Exportado para reutilizarlo en las pruebas; en otros dialectos
// (PostgreSQL) no hace nada, así la misma suite corre sobre ambos.
export async function applySqlitePragmas(sequelizeInstance) {
  if (sequelizeInstance.getDialect() !== 'sqlite') return;
  await sequelizeInstance.query('PRAGMA journal_mode = WAL;');
  await sequelizeInstance.query('PRAGMA foreign_keys = ON;');
}

export async function connectDatabase() {
  await sequelize.authenticate();
  await applySqlitePragmas(sequelize);
  logger.info(`Base de datos conectada (${sequelize.getDialect()})`);
}
