import { sequelize, connectDatabase } from '../src/db/connection.js';
import { createMigrator } from '../src/db/migrator.js';


// Uso: npm run migrate | npm run migrate:undo
const undo = process.argv.includes('--undo');

try {
  await connectDatabase();
  const migrator = createMigrator(sequelize);
  // umzug v3 devuelve un array con las migraciones ejecutadas o revertidas.
  const executed = ((undo ? await migrator.down() : await migrator.up()) ?? []).flat();
  if (executed.length === 0) {
    console.log(undo ? 'Nada que deshacer.' : 'Nada pendiente: la base ya está al día.');
  } else {
    for (const migration of executed) {
      console.log(`${undo ? 'Revertida' : 'Aplicada'}: ${migration.name}`);
    }
  }
} catch (err) {
  console.error(`Error en las migraciones: ${err.message}`);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
