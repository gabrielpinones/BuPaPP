import { connectDatabase, sequelize } from '../src/db/connection.js';
import { env } from '../src/config/env.js';
import { seedsDemoData } from '../src/db/seeders/002-demo-data.js';
import { seedDemoStats } from '../src/db/demoStats.js';

// Uso: npm run seed:demo-stats (después de npm run migrate y npm run seed).
// Pasajeros y solicitudes históricas para los gráficos del panel web; ver
// src/db/demoStats.js. Como el catálogo de demostración, no corre en producción
// salvo con SEED_DEMO_DATA=true.
try {
  if (!seedsDemoData(env)) {
    throw new Error('Datos de demostración desactivados (producción sin SEED_DEMO_DATA=true).');
  }
  await connectDatabase();
  const result = await seedDemoStats();
  console.log(`Pasajeros demo creados: ${result.passengers}`);
  if (result.skipped) {
    console.log(`Viajes y solicitudes: se omiten (${result.skipped}).`);
  } else {
    console.log(`Viajes pasados: ${result.trips} · solicitudes de parada: ${result.requests}`);
  }
} catch (err) {
  console.error(`Error al sembrar los datos de demostración: ${err.message}`);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
