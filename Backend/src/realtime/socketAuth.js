// Esqueleto del middleware de autenticación de Socket.IO.
// La Fase 2 (ACC) verificará aquí el JWT (jti en sessions) y dejará
// socket.user / socket.guestSession para autorizar las salas.
export function socketAuth(_socket, next) {
  next();
}
