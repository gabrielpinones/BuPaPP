// Variables de entorno válidas para la suite; se cargan antes que cualquier
// módulo (vitest corre los setupFiles primero) para que env.js valide en
// modo test sin depender de un .env local.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'error';
process.env.DB_DIALECT = 'sqlite';
process.env.DB_STORAGE = ':memory:';
process.env.JWT_SECRET = 'test-secret-de-al-menos-32-caracteres-ok';
process.env.TOTP_ENCRYPTION_KEY = 'a'.repeat(64);
process.env.ADMIN_SEED_EMAIL = 'admin@voybus.cl';
process.env.ADMIN_SEED_PASSWORD = 'Seed#Clave123';
