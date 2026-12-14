import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { SOCKET_LIMITS } from '../config/constants.js';
import { socketAuth, isStillAuthorized } from './socketAuth.js';
import { createEventRegistrar, reply } from './limits.js';
import { GuestSession, Line, Linkage, Shift, Trip } from '../db/models/index.js';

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
// Cada socket tiene un tope de salas y un presupuesto de eventos (limits.js).
let io = null;

// setTimeout no admite más de 2^31 - 1 ms (unos 24 días).
const MAX_TIMER_MS = 2 ** 31 - 1;

function countRooms(socket, prefix) {
  let count = 0;
  for (const room of socket.rooms) if (room.startsWith(prefix)) count += 1;
  return count;
}

function parseRoomId(value) {
  const id = Number.parseInt(value, 10);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// Líneas que existen, en caché: suscribirse a un id inventado no abre una sala
// ni una consulta por evento. Un id ausente recarga la caché a lo más cada 2 s,
// para que una línea recién creada se pueda seguir sin esperar al vencimiento.
const LINE_CACHE_RELOAD_MS = 2000;
let lineIds = new Set();
let lineIdsLoadedAt = 0;

async function reloadLineIds() {
  const rows = await Line.findAll({ attributes: ['id'], raw: true });
  lineIds = new Set(rows.map((row) => row.id));
  lineIdsLoadedAt = Date.now();
}

// Al crear o borrar una línea: la caché se descarta y la próxima suscripción la recarga.
export function forgetLineIds() {
  lineIdsLoadedAt = 0;
}

async function lineExists(id) {
  const age = Date.now() - lineIdsLoadedAt;
  if (age > SOCKET_LIMITS.LINE_CACHE_SECONDS * 1000) await reloadLineIds();
  if (lineIds.has(id)) return true;
  if (Date.now() - lineIdsLoadedAt > LINE_CACHE_RELOAD_MS) await reloadLineIds();
  return lineIds.has(id);
}

async function canJoinTrip(socket, tripId) {
  const auth = socket.auth;
  if (auth.role === 'ADMIN') return true;
  if (auth.kind === 'guest') {
    // Un invitado vencido no entra a salas aunque su socket siga abierto.
    if (auth.jwtExpiresAt <= Date.now()) return false;
    const guest = await GuestSession.findByPk(auth.guestSessionId, { attributes: ['expiresAt'] });
    if (!guest || guest.expiresAt <= new Date()) return false;
  }
  const trip = await Trip.findByPk(tripId, {
    attributes: ['id'],
    include: [{ model: Shift, required: true, attributes: ['driverId'] }],
  });
  if (!trip) return false;
  if (auth.role === 'DRIVER') return trip.Shift.driverId === auth.userId;
  // Pasajero registrado o invitado: vinculación activa en el viaje.
  const where = { tripId, unlinkedAt: null };
  if (auth.kind === 'guest') where.guestSessionId = auth.guestSessionId;
  else where.userId = auth.userId;
  return (await Linkage.count({ where })) > 0;
}

// Cierra el socket al vencer su sesión. `readLimit` devuelve el vencimiento
// vigente (ms): el de un invitado se desliza con la actividad REST, así que al
// llegar la hora se vuelve a leer y, si se alargó, se reprograma.
function closeAtExpiry(socket, readLimit) {
  let timer = null;
  const arm = (limit) => {
    const delay = Math.min(Math.max(limit - Date.now(), 0), MAX_TIMER_MS);
    timer = setTimeout(async () => {
      try {
        const current = await readLimit();
        if (current > Date.now()) return arm(current);
      } catch (err) {
        logger.debug('No se pudo releer el vencimiento del socket', { message: err.message });
      }
      return socket.disconnect(true);
    }, delay);
    timer.unref();
  };
  arm(socket.auth.expiresAt);
  socket.on('disconnect', () => clearTimeout(timer));
}

async function guestExpiryLimit(socket) {
  const guest = await GuestSession.findByPk(socket.auth.guestSessionId, {
    attributes: ['expiresAt'],
  });
  if (!guest) return 0;
  socket.auth.expiresAt = Math.min(guest.expiresAt.getTime(), socket.auth.jwtExpiresAt);
  return socket.auth.expiresAt;
}

function registerHandlers(socket) {
  const on = createEventRegistrar(socket);
  let subscribingToTrip = false;

  on('line:subscribe', async ({ lineId }, ack) => {
    const id = parseRoomId(lineId);
    if (!id) return reply(ack, { ok: false });
    if (socket.rooms.has(`line:${id}`)) return reply(ack, { ok: true });
    if (countRooms(socket, 'line:') >= SOCKET_LIMITS.MAX_LINE_ROOMS)
      return reply(ack, { ok: false });
    if (!(await lineExists(id))) return reply(ack, { ok: false });
    // La consulta es asíncrona: otro evento pudo llenar el cupo mientras tanto.
    if (countRooms(socket, 'line:') >= SOCKET_LIMITS.MAX_LINE_ROOMS)
      return reply(ack, { ok: false });
    socket.join(`line:${id}`);
    return reply(ack, { ok: true });
  });
  on('line:unsubscribe', ({ lineId }) => {
    const id = parseRoomId(lineId);
    if (id) socket.leave(`line:${id}`);
  });
  on('trip:subscribe', async ({ tripId }, ack) => {
    const id = parseRoomId(tripId);
    if (!id) return reply(ack, { ok: false });
    if (socket.rooms.has(`trip:${id}`)) return reply(ack, { ok: true });
    if (countRooms(socket, 'trip:') >= SOCKET_LIMITS.MAX_TRIP_ROOMS)
      return reply(ack, { ok: false });
    // Una autorización en vuelo a la vez: no se apilan consultas por socket.
    if (subscribingToTrip) return reply(ack, { ok: false });
    subscribingToTrip = true;
    try {
      if (await canJoinTrip(socket, id)) {
        socket.join(`trip:${id}`);
        return reply(ack, { ok: true });
      }
    } finally {
      subscribingToTrip = false;
    }
    return reply(ack, { ok: false });
  });
  on('trip:unsubscribe', ({ tripId }) => {
    const id = parseRoomId(tripId);
    if (id) socket.leave(`trip:${id}`);
  });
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
      closeAtExpiry(socket, async () => socket.auth.expiresAt);
    } else {
      closeAtExpiry(socket, () => guestExpiryLimit(socket));
    }
    // Un handshake que coincidió con una revocación entró a las salas después del
    // cierre de los sockets de la sesión: se vuelve a comprobar ya unido.
    isStillAuthorized(socket.auth)
      .then((authorized) => {
        if (!authorized) socket.disconnect(true);
      })
      .catch(() => socket.disconnect(true));

    registerHandlers(socket);
  });
  return io;
}

// Saca los sockets de una persona de la sala de un viaje cuando pierde el derecho
// a estar en ella (se desvincula, o deja de ser el conductor del turno). La
// pertenencia solo se comprueba al unirse; sin esto seguiría recibiendo los
// eventos del viaje hasta desconectarse.
export function leaveTripRoom({ userId, guestSessionId }, tripId) {
  if (!io) return;
  const personalRoom = guestSessionId ? `guest:${guestSessionId}` : `user:${userId}`;
  io.in(personalRoom).socketsLeave(`trip:${tripId}`);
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

// Fin o cancelación de un viaje en curso: llega a las mismas salas que
// vehicle:position para que los mapas quiten el vehículo de inmediato.
export function publishTripEnded({ tripId, lineId, status, endReason, endedAt }) {
  if (!io) return;
  io.to(`line:${lineId}`)
    .to(`trip:${tripId}`)
    .to('admin')
    .emit('trip:ended', { tripId, lineId, status, endReason, endedAt });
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
