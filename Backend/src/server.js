import http from 'node:http';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { createApp } from './app.js';
import { connectDatabase, sequelize } from './db/connection.js';
import { attachRealtime } from './realtime/index.js';
import { startJobs } from './jobs/index.js';

try {
  await connectDatabase();
} catch (err) {
  logger.error('No se pudo conectar a la base de datos', { stack: err.stack });
  process.exit(1);
}

const app = createApp();
const server = http.createServer(app);
const io = attachRealtime(server);
const stopJobs = startJobs();

server.listen(env.PORT, () => {
  logger.info(`VoyBus API escuchando en http://localhost:${env.PORT} (docs en /api/docs)`);
});

// Apagado ordenado: deja de aceptar conexiones, detiene los cron, cierra
// Socket.IO y la BD.
let shuttingDown = false;
function shutdown(signal, exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`Señal ${signal}: apagado ordenado`);
  setTimeout(() => process.exit(1), 5000).unref();
  stopJobs();
  io.close();
  server.close(async () => {
    await sequelize.close();
    process.exit(exitCode);
  });
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// Red de seguridad: un error que ningún handler atrapó deja el proceso en un
// estado indefinido, así que se registra y se apaga ordenadamente con código 1
// (el supervisor lo levanta). Los handlers de socket atrapan lo suyo en
// realtime/limits.js; esto cubre lo que se escape.
process.on('uncaughtException', (err) => {
  logger.error('Excepción no capturada', { stack: err?.stack });
  shutdown('uncaughtException', 1);
});
process.on('unhandledRejection', (reason) => {
  logger.error('Promesa rechazada sin manejar', { stack: reason?.stack ?? String(reason) });
  shutdown('unhandledRejection', 1);
});
