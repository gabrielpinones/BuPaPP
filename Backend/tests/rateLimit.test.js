import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RATE_LIMIT } from '../src/config/constants.js';

// Limitador por IP: ventana fija en memoria. Se prueba el middleware sin HTTP
// (req y res simulados) y con el reloj simulado, para recorrer ventanas enteras.

const WINDOW_MS = RATE_LIMIT.WINDOW_MINUTES * 60 * 1000;
const MINUTE_MS = 60 * 1000;

let rateLimit;

// Una solicitud que termina con `statusCode`. Devuelve el error que pasa a next()
// (429) o undefined si la dejó pasar.
function hit(limiter, { ip = '10.0.0.1', statusCode = 200 } = {}) {
  const res = new EventEmitter();
  res.statusCode = statusCode;
  const next = vi.fn();
  limiter({ ip, socket: {} }, res, next);
  res.emit('finish');
  return next.mock.calls[0][0];
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  ({ rateLimit } = await import('../src/shared/rateLimit.js'));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('rateLimit', () => {
  it('rechaza con 429 la solicitud que pasa del máximo de la ventana', () => {
    const limiter = rateLimit({ keyPrefix: 'a', maxRequests: 3 });
    for (let i = 0; i < 3; i += 1) expect(hit(limiter)).toBeUndefined();
    const blocked = hit(limiter);
    expect(blocked).toMatchObject({ status: 429, code: 'RATE_LIMITED' });
  });

  it('lleva una cuenta por prefijo y por IP', () => {
    const limiter = rateLimit({ keyPrefix: 'a', maxRequests: 1 });
    const other = rateLimit({ keyPrefix: 'b', maxRequests: 1 });
    expect(hit(limiter, { ip: '10.0.0.1' })).toBeUndefined();
    expect(hit(limiter, { ip: '10.0.0.2' })).toBeUndefined();
    expect(hit(other, { ip: '10.0.0.1' })).toBeUndefined();
    expect(hit(limiter, { ip: '10.0.0.1' })).toBeDefined();
  });

  it('abre una ventana nueva cuando pasa la anterior', () => {
    const limiter = rateLimit({ keyPrefix: 'a', maxRequests: 1 });
    expect(hit(limiter)).toBeUndefined();
    expect(hit(limiter)).toBeDefined();
    vi.advanceTimersByTime(WINDOW_MS);
    expect(hit(limiter)).toBeUndefined();
  });

  it('el barrido periódico no borra los contadores de una ventana abierta', () => {
    const limiter = rateLimit({ keyPrefix: 'a', maxRequests: 2 });
    // El barrido corre cada ventana desde que se cargó el módulo. Esta ventana
    // se abre a 1 minuto de él, así que la cuenta debe sobrevivir.
    vi.advanceTimersByTime(WINDOW_MS - MINUTE_MS);
    expect(hit(limiter)).toBeUndefined();
    expect(hit(limiter)).toBeUndefined();
    vi.advanceTimersByTime(MINUTE_MS);
    expect(hit(limiter)).toMatchObject({ status: 429 });
  });

  describe('con countFailuresOnly', () => {
    it('las respuestas correctas no gastan cupo y las fallidas sí', () => {
      const limiter = rateLimit({ keyPrefix: 'a', maxRequests: 2, countFailuresOnly: true });
      for (let i = 0; i < 10; i += 1) expect(hit(limiter, { statusCode: 201 })).toBeUndefined();
      expect(hit(limiter, { statusCode: 404 })).toBeUndefined();
      expect(hit(limiter, { statusCode: 409 })).toBeUndefined();
      expect(hit(limiter, { statusCode: 404 })).toMatchObject({ status: 429 });
      // Con el cupo agotado tampoco pasa un acierto.
      expect(hit(limiter, { statusCode: 201 })).toMatchObject({ status: 429 });
    });

    it('toma el cupo antes de responder, así que una ráfaga no lo esquiva', () => {
      const limiter = rateLimit({ keyPrefix: 'a', maxRequests: 2, countFailuresOnly: true });
      const results = [];
      const pending = [];
      for (let i = 0; i < 5; i += 1) {
        const res = new EventEmitter();
        res.statusCode = 404;
        const next = vi.fn();
        limiter({ ip: '10.0.0.1', socket: {} }, res, next);
        results.push(next.mock.calls[0][0]);
        pending.push(res);
      }
      pending.forEach((res) => res.emit('finish'));
      expect(results.filter((error) => error === undefined)).toHaveLength(2);
      expect(results.filter((error) => error?.status === 429)).toHaveLength(3);
    });
  });
});
