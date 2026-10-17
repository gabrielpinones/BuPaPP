import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { socketAuth } from './socketAuth.js';

// Socket.IO adjunto al mismo servidor HTTP. Salas del flujo de parada (doc
// 2.2): los administradores entran a «admin» al conectar y cualquier cliente
// autenticado se suscribe a «line:{id}» (mapa público, RED-03) y
// «trip:{id}» (seguido de un viaje; la Fase 5 limitará esta sala a los
// pasajeros vinculados, C43).
let io = null;

function joinLine(socket, lineId) {
  socket.join(`line:${lineId}`);
}

function joinTrip(socket, tripId) {
  socket.join(`trip:${tripId}`);
}

export function attachRealtime(httpServer) {
  io = new Server(httpServer, {
    cors: { origin: env.CORS_ORIGIN === '*' ? '*' : env.CORS_ORIGIN.split(',') },
  });
  io.use(socketAuth);
  io.on('connection', (socket) => {
    logger.debug('Socket conectado', { socketId: socket.id });
    if (socket.auth.role === 'ADMIN') socket.join('admin');

    socket.on('line:subscribe', ({ lineId } = {}) => {
      const id = Number.parseInt(lineId, 10);
      if (Number.isInteger(id) && id > 0) joinLine(socket, id);
    });
    socket.on('line:unsubscribe', ({ lineId } = {}) => {
      const id = Number.parseInt(lineId, 10);
      if (Number.isInteger(id) && id > 0) socket.leave(`line:${id}`);
    });
    socket.on('trip:subscribe', ({ tripId } = {}) => {
      const id = Number.parseInt(tripId, 10);
      if (Number.isInteger(id) && id > 0) joinTrip(socket, id);
    });
    socket.on('trip:unsubscribe', ({ tripId } = {}) => {
      const id = Number.parseInt(tripId, 10);
      if (Number.isInteger(id) && id > 0) socket.leave(`trip:${id}`);
    });
  });
  return io;
}

// Última posición de un vehículo en viaje: sale a la sala de la línea, la
// del viaje y la de administración (doc 2.2). Sin servidor Socket.IO
// (p. ej. pruebas que solo usan REST) la publicación se omite.
export function publishVehiclePosition(position) {
  if (!io) return;
  io.to(`line:${position.lineId}`)
    .to(`trip:${position.tripId}`)
    .to('admin')
    .emit('vehicle:position', position);
}
