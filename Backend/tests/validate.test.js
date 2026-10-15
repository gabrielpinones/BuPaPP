import { describe, expect, it } from 'vitest';
import express from 'express';
import request from 'supertest';
import { z } from 'zod';
import { validate } from '../src/middlewares/validate.js';
import { errorHandler } from '../src/middlewares/errorHandler.js';

const app = express();
app.use(express.json());
app.post('/echo', validate({ body: z.object({ name: z.string().min(2) }) }), (req, res) =>
  res.json(req.validated.body),
);
app.get(
  '/items',
  validate({ query: z.object({ page: z.coerce.number().int().min(1).default(1) }) }),
  (req, res) => res.json(req.validated.query),
);
app.use(errorHandler);

describe('middleware validate', () => {
  it('rechaza un cuerpo inválido con 400 y el detalle por campo', async () => {
    const res = await request(app).post('/echo').send({});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details[0].path).toBe('name');
  });

  it('deja el valor validado en req.validated.body', async () => {
    const res = await request(app).post('/echo').send({ name: 'Ana' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ name: 'Ana' });
  });

  it('aplica valores por defecto en la query', async () => {
    const res = await request(app).get('/items');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ page: 1 });
  });

  it('rechaza una query que no cumple el esquema', async () => {
    const res = await request(app).get('/items?page=abc');
    expect(res.status).toBe(400);
  });
});
