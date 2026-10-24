// Variables de entorno válidas para la suite; se cargan antes que cualquier
// módulo (vitest corre los setupFiles primero) para que env.js valide en
// modo test sin depender de un .env local.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'error';
process.env.JWT_SECRET = 'test-secret-de-al-menos-32-caracteres-ok';
process.env.TOTP_ENCRYPTION_KEY = 'a'.repeat(64);
process.env.ADMIN_SEED_EMAIL = 'admin@voybus.cl';
process.env.ADMIN_SEED_PASSWORD = 'Seed#Clave123';

// Por defecto la suite corre sobre SQLite en memoria. Con TEST_DATABASE_URL
// corre sobre PostgreSQL (ver README, «Pruebas sobre PostgreSQL»): como cada
// archivo de prueba migra desde cero, aquí se recrea el esquema `public` antes
// de cada uno. Solo se hace en una base cuyo nombre lleva «test», para no
// borrar nunca la base de desarrollo ni la de producción por un descuido.
if (process.env.TEST_DATABASE_URL) {
  const testUrl = new URL(process.env.TEST_DATABASE_URL);
  if (!/test/i.test(testUrl.pathname)) {
    throw new Error(
      'TEST_DATABASE_URL debe apuntar a una base de pruebas (su nombre lleva "test"): ' +
        'la suite recrea el esquema public.',
    );
  }
  process.env.DB_DIALECT = 'postgres';
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  const { default: pg } = await import('pg');
  const client = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
  await client.connect();
  await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await client.end();
} else {
  process.env.DB_DIALECT = 'sqlite';
  process.env.DB_STORAGE = ':memory:';
  delete process.env.DATABASE_URL;
}
