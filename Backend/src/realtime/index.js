import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { socketAuth } from './socketAuth.js';

// Socket.IO adjunto al mismo servidor HTTP. Sin eventos todavía: las salas
// line:{id}, trip:{id} y admin, y los eventos del flujo de parada, llegan en
// la Fase 4.
export function attachRealtime(httpServer) {
  const io = new Server(httpServer, {
    cors: { origin: env.CORS_ORIGIN === '*' ? '*' : env.CORS_ORIGIN.split(',') },
  });
  io.use(socketAuth);
  io.on('connection', (socket) => {
    logger.debug('Socket conectado', { socketId: socket.id });
  });
  return io;
}
