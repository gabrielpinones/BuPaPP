import { Op } from 'sequelize';

// La clave de idempotencia de stop_requests (C50) pasa de única global a única
// por vinculación: dos pasajeros que generan la misma clave no chocan entre sí.
//
// En 005 la columna se creó con `unique: true`, que queda como UNIQUE en línea:
// PostgreSQL la nombra stop_requests_idempotency_key_key y SQLite la guarda como
// sqlite_autoindex_stop_requests_1, que no se puede borrar. En SQLite se recrea la
// tabla con su mismo CREATE TABLE menos ese UNIQUE (nada referencia stop_requests)
// y se vuelve a crear el índice parcial de 005, que cae junto con la tabla.
// Todo va en una transacción (el DDL de SQLite y de PostgreSQL es transaccional):
// si la copia falla, no quedan stop_requests_new ni la tabla borrada.

const COLUMN = '`idempotency_key` VARCHAR(255)';
const PG_CONSTRAINT = 'stop_requests_idempotency_key_key';
const INDEX = 'uq_stop_requests_linkage_idempotency_key';

async function rebuildSqliteTable(queryInterface, fromColumn, toColumn, transaction) {
  const { sequelize } = queryInterface;
  const [[table]] = await sequelize.query(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'stop_requests'",
    { transaction },
  );
  // Tras un RENAME, SQLite guarda el nombre entre comillas dobles.
  const header = /^CREATE TABLE [`"]stop_requests[`"]/;
  if (!header.test(table.sql) || !table.sql.includes(fromColumn)) {
    throw new Error(`CREATE TABLE de stop_requests inesperado: ${table.sql}`);
  }
  const createSql = table.sql
    .replace(header, 'CREATE TABLE `stop_requests_new`')
    .replace(fromColumn, toColumn);
  await sequelize.query(createSql, { transaction });
  await sequelize.query('INSERT INTO stop_requests_new SELECT * FROM stop_requests', {
    transaction,
  });
  await sequelize.query('DROP TABLE stop_requests', { transaction });
  await sequelize.query('ALTER TABLE stop_requests_new RENAME TO stop_requests', { transaction });
  await queryInterface.addIndex('stop_requests', {
    fields: ['linkage_id'],
    unique: true,
    name: 'uq_stop_requests_open_per_linkage',
    where: { status: { [Op.ne]: 'CLOSED' } },
    transaction,
  });
}

export async function up({ context: queryInterface }) {
  await queryInterface.sequelize.transaction(async (transaction) => {
    if (queryInterface.sequelize.getDialect() === 'sqlite') {
      await rebuildSqliteTable(queryInterface, `${COLUMN} UNIQUE`, COLUMN, transaction);
    } else {
      await queryInterface.removeConstraint('stop_requests', PG_CONSTRAINT, { transaction });
    }
    await queryInterface.addIndex('stop_requests', {
      fields: ['linkage_id', 'idempotency_key'],
      unique: true,
      name: INDEX,
      transaction,
    });
  });
}

export async function down({ context: queryInterface }) {
  await queryInterface.sequelize.transaction(async (transaction) => {
    await queryInterface.removeIndex('stop_requests', INDEX, { transaction });
    if (queryInterface.sequelize.getDialect() === 'sqlite') {
      await rebuildSqliteTable(queryInterface, COLUMN, `${COLUMN} UNIQUE`, transaction);
    } else {
      await queryInterface.addConstraint('stop_requests', {
        fields: ['idempotency_key'],
        type: 'unique',
        name: PG_CONSTRAINT,
        transaction,
      });
    }
  });
}
