import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { socketAuth } from './socketAuth.js';
import { Linkage, Shift, Trip } from '../db/models/index.js';

// Socket.IO adjunto al mismo servidor HTTP. Salas del flujo de parada (doc
// 2.2): los administradores entran a «admin» al conectar y cualquier cliente
// autenticado se suscribe a «line:{id}» (mapa público, RED-03). La sala
// «trip:{id}» (VIA-03, C43) solo admite al conductor de ese viaje, a los
// admin y a pasajeros/invitados con una vinculación activa en él.
// Cada cliente entra además a su sala personal «user:{id}» o «guest:{id}», por
// donde llega «notification:new» (Fase 8). Los usuarios entran también a
// «session:{jti}»: la autenticación solo se comprueba al conectar, así que al
// cerrar sesión, cambiar la contraseña o deshabilitar la cuenta se cierran los
// sockets de esa sesión o de ese usuario, y al vencer la sesión cierra el suyo.
let io = null;

// setTimeout no admite más de 2^31 - 1 ms (unos 24 días).
const MAX_TIMER_MS = 2 ** 31 - 1;

function joinLine(socket, lineId) {
  socket.join(`line:${lineId}`);
}

async function canJoinTrip(socket, tripId) {
  const auth = socket.auth;
  if (auth.role === 'ADMIN') return true;
  const trip = await Trip.findByPk(tripId, { include: [{ model: Shift, required: true }] });
  if (!trip) return false;
  if (auth.role === 'DRIVER') return trip.Shift.driverId === auth.userId;
  // Pasajero registrado o invitado: vinculación activa en el viaje.
  const where = { tripId, unlinkedAt: null };
  if (auth.kind === 'guest') where.guestSessionId = auth.guestSessionId;
  else where.userId = auth.userId;
  return (await Linkage.count({ where })) > 0;
}

export function attachRealtime(httpServer) {
  io = new Server(httpServer, {
    cors: { origin: env.CORS_ORIGIN === '*' ? '*' : env.CORS_ORIGIN.split(',') },
  });
  io.use(socketAuth);
  io.on('connection', (socket) => {
    logger.debug('Socket conectado', { socketId: socket.id });
    if (socket.auth.role === 'ADMIN') socket.join('admin');
    // Sala personal para los avisos (C02: respaldo si el push no llega).
    if (socket.auth.kind === 'guest') socket.join(`guest:${socket.auth.guestSessionId}`);
    else socket.join(`user:${socket.auth.userId}`);
    if (socket.auth.kind === 'user') {
      socket.join(`session:${socket.auth.jti}`);
      const untilExpiry = Math.min(Math.max(socket.auth.expiresAt - Date.now(), 0), MAX_TIMER_MS);
      const expiryTimer = setTimeout(() => socket.disconnect(true), untilExpiry);
      expiryTimer.unref();
      socket.on('disconnect', () => clearTimeout(expiryTimer));
    }

    socket.on('line:subscribe', ({ lineId } = {}) => {
      const id = Number.parseInt(lineId, 10);
      if (Number.isInteger(id) && id > 0) joinLine(socket, id);
    });
    socket.on('line:unsubscribe', ({ lineId } = {}) => {
      const id = Number.parseInt(lineId, 10);
      if (Number.isInteger(id) && id > 0) socket.leave(`line:${id}`);
    });
    socket.on('trip:subscribe', async ({ tripId } = {}, ack = () => {}) => {
      const id = Number.parseInt(tripId, 10);
      if (!Number.isInteger(id) || id <= 0) return ack({ ok: false });
      try {
        if (await canJoinTrip(socket, id)) {
          socket.join(`trip:${id}`);
          return ack({ ok: true });
        }
      } catch (err) {
        logger.error('Error autorizando sala del viaje', { stack: err.stack });
      }
      return ack({ ok: false });
    });
    socket.on('trip:unsubscribe', ({ tripId } = {}) => {
      const id = Number.parseInt(tripId, 10);
      if (Number.isInteger(id) && id > 0) socket.leave(`trip:${id}`);
    });
  });
  return io;
}

// Evento a la sala de un viaje (request:status, stop:requested…).
export function publishToTripRoom(tripId, event, payload) {
  if (!io) return;
  io.to(`trip:${tripId}`).emit(event, payload);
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

// Aviso nuevo al dueño de la notificación (usuario o invitado), sin pasar por
// las salas del viaje: el contenido es personal.
export function publishToUser(userId, event, payload) {
  if (!io) return;
  io.to(`user:${userId}`).emit(event, payload);
}

export function publishToGuest(guestSessionId, event, payload) {
  if (!io) return;
  io.to(`guest:${guestSessionId}`).emit(event, payload);
}

// Cierra los sockets de una sesión (cerrar sesión) o de todas las de un usuario
// (cambio de contraseña, cuenta deshabilitada). El cliente no se reconecta solo
// tras un cierre del servidor: tiene que iniciar sesión de nuevo.
export function disconnectSession(jti) {
  if (!io) return;
  io.in(`session:${jti}`).disconnectSockets(true);
}

export function disconnectUser(userId) {
  if (!io) return;
  io.in(`user:${userId}`).disconnectSockets(true);
}
