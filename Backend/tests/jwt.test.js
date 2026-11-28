import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { env } from '../src/config/env.js';
import {
  signGuestToken,
  signTwoFactorPendingToken,
  signUserToken,
  verifySessionToken,
  verifyToken,
} from '../src/shared/jwt.js';

// Tres tipos de token firmados con el mismo secreto: sesión de usuario, sesión
// de invitado y el paso intermedio de 2FA. Solo los dos primeros son sesiones.

const user = { id: 7, role: 'DRIVER' };
const forged = (claims) =>
  jwt.sign(claims, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '5m', issuer: 'voybus-api' });

describe('verifySessionToken', () => {
  it('acepta el token de sesión de usuario y el de invitado', () => {
    expect(verifySessionToken(signUserToken(user).token)).toMatchObject({ sub: 7, role: 'DRIVER' });
    expect(verifySessionToken(signGuestToken({ id: 3 }).token)).toMatchObject({ role: 'GUEST' });
  });

  it('rechaza el token intermedio de 2FA aunque verifyToken lo dé por válido', () => {
    const pending = signTwoFactorPendingToken(user);
    expect(verifyToken(pending)).toMatchObject({ purpose: '2fa' });
    expect(verifySessionToken(pending)).toBeNull();
  });

  it('rechaza el token de invitado a las 24 h de crearse, aunque la ventana en la BD siga abierta', () => {
    const day = 24 * 60 * 60;
    const issuedAt = Math.floor(Date.now() / 1000) - day - 60;
    const old = jwt.sign({ sub: 3, role: 'GUEST', iat: issuedAt }, env.JWT_SECRET, {
      algorithm: 'HS256',
      expiresIn: `${24}h`,
      issuer: 'voybus-api',
    });
    expect(verifySessionToken(old)).toBeNull();
  });

  it('rechaza un token de usuario sin jti, uno con otro firmante y uno alterado', () => {
    expect(verifySessionToken(forged({ sub: 7, role: 'DRIVER' }))).toBeNull();
    expect(
      verifySessionToken(
        jwt.sign({ sub: 7, role: 'DRIVER', jti: 'x' }, 'otro-secreto-de-al-menos-32-caracteres!'),
      ),
    ).toBeNull();
    expect(verifySessionToken(`${signUserToken(user).token}x`)).toBeNull();
    expect(verifySessionToken('no-es-un-jwt')).toBeNull();
  });
});
