import { DataTypes, fn } from 'sequelize';
import { STOP_SECTOR } from '../enums.js';

// Ficha del paradero para el panel web: sector, descripción, dirección,
// equipamiento (arreglo JSON de textos), accesibilidad, referencia, foto y
// fecha de alta.
//
// Las filas existentes reciben el sector según su latitud, con los umbrales de
// STOP_SECTOR_LATITUDE (config/constants.js) congelados aquí: NORTE desde
// -23.620, SUR bajo -23.660 y CENTRO entre ambos.
//
// created_at: PostgreSQL rellena las filas con DEFAULT now(). SQLite no admite
// un valor por defecto no constante en ADD COLUMN, así que la columna nace con
// una fecha fija y se rellena con la hora actual; las altas nuevas la reciben
// del modelo (defaultValue NOW).

const NORTH_FROM = -23.62;
const SOUTH_BELOW = -23.66;
const ENUM_TYPE = 'enum_stops_sector';

const OPTIONAL_COLUMNS = {
  description: DataTypes.TEXT,
  address: DataTypes.STRING,
  amenities: DataTypes.JSON,
  accessibility: DataTypes.STRING,
  landmark: DataTypes.STRING,
  image_url: DataTypes.STRING,
};

export async function up({ context: queryInterface }) {
  const { sequelize } = queryInterface;
  const isSqlite = sequelize.getDialect() === 'sqlite';
  await sequelize.transaction(async (transaction) => {
    await queryInterface.addColumn(
      'stops',
      'sector',
      { type: DataTypes.ENUM(...STOP_SECTOR), allowNull: false, defaultValue: 'CENTRO' },
      { transaction },
    );
    await sequelize.query('UPDATE stops SET sector = :sector WHERE latitude >= :limit', {
      replacements: { sector: 'NORTE', limit: NORTH_FROM },
      transaction,
    });
    await sequelize.query('UPDATE stops SET sector = :sector WHERE latitude < :limit', {
      replacements: { sector: 'SUR', limit: SOUTH_BELOW },
      transaction,
    });

    for (const [column, type] of Object.entries(OPTIONAL_COLUMNS)) {
      await queryInterface.addColumn('stops', column, { type, allowNull: true }, { transaction });
    }

    await queryInterface.addColumn(
      'stops',
      'created_at',
      {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: isSqlite ? new Date(0) : fn('NOW'),
      },
      { transaction },
    );
    if (isSqlite) {
      // Texto en UTC con el formato de Sequelize: un Date en replacements sale con
      // el desfase local (-03:00) y el lector de SQLite lo tomaría como UTC.
      const now = new Date().toISOString().replace('T', ' ').replace('Z', ' +00:00');
      await sequelize.query('UPDATE stops SET created_at = :now', {
        replacements: { now },
        transaction,
      });
    }
  });
}

export async function down({ context: queryInterface }) {
  const { sequelize } = queryInterface;
  const isSqlite = sequelize.getDialect() === 'sqlite';
  const columns = ['created_at', ...Object.keys(OPTIONAL_COLUMNS).reverse(), 'sector'];
  await sequelize.transaction(async (transaction) => {
    for (const column of columns) {
      if (isSqlite) {
        // Ver 010: recrear stops falla con las filas que otras tablas referencian.
        await sequelize.query(`ALTER TABLE stops DROP COLUMN ${column}`, { transaction });
      } else {
        await queryInterface.removeColumn('stops', column, { transaction });
      }
    }
    if (!isSqlite) await sequelize.query(`DROP TYPE IF EXISTS "${ENUM_TYPE}"`, { transaction });
  });
}
