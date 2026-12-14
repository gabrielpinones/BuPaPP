import { sequelize, connectDatabase } from '../src/db/connection.js';
import { createSeeder } from '../src/db/migrator.js';
import { insertDefaultOperationSettings } from '../src/db/seeders/001-operation-settings.js';

// Uso: npm run seed
try {
  await connectDatabase();
  const seeder = createSeeder(sequelize);
  const executed = await seeder.up();
  if (executed.length === 0) {
    console.log('Nada que sembrar: los seeders ya se ejecutaron.');
  } else {
    for (const seed of executed) {
      console.log(`Sembrado: ${seed.name}`);
    }
  }

  // Garantía idempotente: si la migración se deshizo y rehízo, la fila por
  // defecto puede faltar aunque el seeder ya figure como ejecutado.
  const queryInterface = sequelize.getQueryInterface();
  let tableExists = true;
  try {
    await queryInterface.describeTable('operation_settings');
  } catch {
    tableExists = false;
    console.warn('La tabla operation_settings no existe: corre primero npm run migrate.');
    process.exitCode = 1;
  }
  if (tableExists) {
    const [rows] = await sequelize.query('SELECT COUNT(*) AS n FROM operation_settings');
    if (Number(rows[0].n) === 0) {
      await insertDefaultOperationSettings(queryInterface);
      console.log('Fila por defecto de operation_settings restaurada.');
    }
  }
} catch (err) {
  console.error(`Error en los seeders: ${err.message}`);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
