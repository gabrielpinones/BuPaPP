import { SOCKET_LIMITS } from '../config/constants.js';
import { logger } from '../config/logger.js';

// Contención de los eventos de un socket (hallazgos de la auditoría): un cliente
// puede mandar cualquier cosa por cualquier evento, así que cada handler recibe
// un objeto (nunca null ni un número), un ack que siempre es función, un
// presupuesto de eventos y una red de seguridad que registra el error en vez de
// dejarlo escapar al proceso, que aloja también la API REST y los cron.

const noop = () => {};

function reply(ack, response) {
  try {
    ack(response);
  } catch (err) {
    logger.debug('No se pudo responder el ack del socket', { message: err.message });
  }
}

// Cubo de fichas: BURST_EVENTS de ráfaga y REFILL_PER_SECOND de recarga.
function createBucket({ capacity, refillPerSecond }) {
  let tokens = capacity;
  let last = Date.now();
  return () => {
    const now = Date.now();
    tokens = Math.min(capacity, tokens + ((now - last) / 1000) * refillPerSecond);
    last = now;
    if (tokens < 1) return false;
    tokens -= 1;
    return true;
  };
}

// Registra `handler(payload, ack)` para `event` con el payload y el ack
// saneados, el presupuesto del socket y el manejo de errores. Un cliente que
// sigue enviando eventos con el cubo vacío se desconecta.
export function createEventRegistrar(socket) {
  const take = createBucket({
    capacity: SOCKET_LIMITS.BURST_EVENTS,
    refillPerSecond: SOCKET_LIMITS.REFILL_PER_SECOND,
  });
  let rejected = 0;

  return function on(event, handler) {
    socket.on(event, (...args) => {
      const last = args[args.length - 1];
      const ack = typeof last === 'function' ? last : noop;
      const payload = args[0] !== null && typeof args[0] === 'object' ? args[0] : {};

      if (!take()) {
        rejected += 1;
        if (rejected > SOCKET_LIMITS.MAX_REJECTED_EVENTS) socket.disconnect(true);
        return reply(ack, { ok: false, error: 'RATE_LIMITED' });
      }

      const fail = (err) => {
        logger.error(`Error en el evento de socket ${event}`, { stack: err?.stack });
        reply(ack, { ok: false });
      };
      try {
        const result = handler(payload, ack);
        if (result && typeof result.catch === 'function') result.catch(fail);
      } catch (err) {
        fail(err);
      }
      return undefined;
    });
  };
}

export { reply };
