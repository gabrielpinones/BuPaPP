import { describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { logger } from '../src/config/logger.js';
import { redactUrl, requestLogger } from '../src/middlewares/requestLogger.js';
import { notFound } from '../src/middlewares/notFound.js';
import { errorHandler } from '../src/middlewares/errorHandler.js';

// Los enlaces de recuperación y activación llevan el token en la URL: el
// registro de solicitudes no debe guardarlo (regla de seguridad del proyecto).

describe('redactUrl', () => {
  it('oculta el token de los enlaces de correo y deja el resto', () => {
    expect(redactUrl('/api/v1/auth/password/reset?token=abc123')).toBe(
      '/api/v1/auth/password/reset?token=[oculto]',
    );
    expect(redactUrl('/api/v1/auth/activate?x=1&token=abc123&y=2')).toBe(
      '/api/v1/auth/activate?x=1&token=[oculto]&y=2',
    );
    expect(redactUrl('/api/v1/lines?page=2')).toBe('/api/v1/lines?page=2');
  });
});

describe('requestLogger', () => {
  it('no registra el token de la URL', async () => {
    const http = vi.spyOn(logger, 'http').mockImplementation(() => logger);
    const app = express();
    app.use(requestLogger);
    app.get('/enlace', (_req, res) => res.send('ok'));

    await request(app).get('/enlace?token=secreto123').expect(200);
    await new Promise((resolve) => setImmediate(resolve));

    const [, fields] = http.mock.calls.at(-1);
    expect(fields.url).toBe('/enlace?token=[oculto]');
    expect(JSON.stringify(http.mock.calls)).not.toContain('secreto123');
    http.mockRestore();
  });
});

describe('ruta no encontrada', () => {
  it('no deja el token de la URL ni en el registro ni en la respuesta', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => logger);
    const app = express();
    app.use(notFound);
    app.use(errorHandler);

    // Un enlace de correo que no enruta (p. ej. con barra doble) cae aquí con su token.
    const response = await request(app).get('//api/v1/auth/password/reset?token=secreto456');
    expect(response.status).toBe(404);
    expect(JSON.stringify(response.body)).not.toContain('secreto456');
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secreto456');
    warn.mockRestore();
  });
});
