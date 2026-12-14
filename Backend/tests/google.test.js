import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// verifyGoogleIdToken con el cliente de Google simulado (no hay red): solo
// acepta tokens cuyo correo Google declara verificado.

const payloads = new Map();
vi.mock('google-auth-library', () => ({
  OAuth2Client: class {
    async verifyIdToken({ idToken }) {
      if (!payloads.has(idToken)) throw new Error('token inválido');
      return { getPayload: () => payloads.get(idToken) };
    }
  },
}));

import { env } from '../src/config/env.js';
import { verifyGoogleIdToken } from '../src/modules/acc/google.js';

const original = env.GOOGLE_CLIENT_ID;

beforeEach(() => {
  env.GOOGLE_CLIENT_ID = 'cliente-de-prueba.apps.googleusercontent.com';
  payloads.clear();
});

afterEach(() => {
  env.GOOGLE_CLIENT_ID = original;
});

describe('verifyGoogleIdToken', () => {
  it('devuelve el perfil cuando Google verificó el correo', async () => {
    payloads.set('ok', {
      email: 'Persona@Gmail.com',
      email_verified: true,
      sub: 'sub-1',
      name: 'P',
    });
    await expect(verifyGoogleIdToken('ok')).resolves.toEqual({
      email: 'persona@gmail.com',
      name: 'P',
      providerUserId: 'sub-1',
    });
  });

  it('rechaza un correo sin verificar o sin el campo email_verified', async () => {
    payloads.set('sin-verificar', { email: 'a@b.cl', email_verified: false, sub: 'sub-2' });
    payloads.set('sin-campo', { email: 'a@b.cl', sub: 'sub-3' });
    payloads.set('texto', { email: 'a@b.cl', email_verified: 'true', sub: 'sub-4' });
    for (const token of ['sin-verificar', 'sin-campo', 'texto']) {
      await expect(verifyGoogleIdToken(token), token).rejects.toMatchObject({
        status: 401,
        message: expect.stringContaining('no está verificado'),
      });
    }
  });

  it('rechaza un token sin correo, uno inválido y la falta de configuración', async () => {
    payloads.set('sin-correo', { email_verified: true, sub: 'sub-5' });
    await expect(verifyGoogleIdToken('sin-correo')).rejects.toMatchObject({ status: 401 });
    await expect(verifyGoogleIdToken('desconocido')).rejects.toMatchObject({ status: 401 });

    env.GOOGLE_CLIENT_ID = undefined;
    await expect(verifyGoogleIdToken('ok')).rejects.toMatchObject({
      status: 503,
      code: 'GOOGLE_NOT_CONFIGURED',
    });
  });
});
