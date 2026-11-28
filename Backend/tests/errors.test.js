import { describe, expect, it } from 'vitest';
import express from 'express';
import request from 'supertest';
import { errorHandler } from '../src/middlewares/errorHandler.js';
import { notFound } from '../src/middlewares/notFound.js';
import {
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../src/shared/errors.js';
import { conflictWithAffected } from '../src/shared/force.js';

const app = express();
app.use(express.json());
app.get('/fails/validation', () => {
  throw new ValidationError();
});
app.get('/fails/unauthorized', () => {
  throw new UnauthorizedError();
});
app.get('/fails/forbidden', () => {
  throw new ForbiddenError();
});
app.get('/fails/notfound', () => {
  throw new NotFoundError();
});
app.get('/fails/conflict', () => {
  throw conflictWithAffected('Hay viajes futuros afectados', [{ id: 7 }, { id: 9 }]);
});
app.get('/fails/unknown', () => {
  throw new Error('detalle interno que no debe filtrarse');
});
app.use(notFound);
app.use(errorHandler);

describe('formato de error oficial', () => {
  it.each([
    ['/fails/validation', 400, 'VALIDATION_ERROR'],
    ['/fails/unauthorized', 401, 'UNAUTHORIZED'],
    ['/fails/forbidden', 403, 'FORBIDDEN'],
    ['/fails/notfound', 404, 'NOT_FOUND'],
    ['/fails/conflict', 409, 'CONFLICT'],
  ])('%s responde %i con { error: { code, message } }', async (path, status, code) => {
    const res = await request(app).get(path);
    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
    expect(res.body.error.message).toBeTypeOf('string');
  });

  it('el 409 lleva la lista de afectados en details', async () => {
    const res = await request(app).get('/fails/conflict');
    expect(res.body.error.details.affected).toEqual([{ id: 7 }, { id: 9 }]);
  });

  it('una ruta inexistente responde 404 con el formato oficial', async () => {
    const res = await request(app).get('/no-existo');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('un error desconocido responde 500 sin filtrar el detalle interno', async () => {
    const res = await request(app).get('/fails/unknown');
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(res.body.error.message).not.toContain('detalle interno');
  });

  it('un JSON mal formado responde 400', async () => {
    const res = await request(app)
      .post('/cualquier')
      .set('Content-Type', 'application/json')
      .send('{mal formado');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
