/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildDeleteAccountBody, deleteAccountError } from './deleteAccountRules.ts';

const empty = { password: '', idToken: '', code: '' };

test('EMAIL/PHONE: body con password', () => {
  const r = buildDeleteAccountBody({ authProvider: 'EMAIL' }, { ...empty, password: 'Abc123!x' });
  assert.deepEqual(r, { ok: true, body: { password: 'Abc123!x' } });
});

test('clave vacía falla', () => {
  const r = buildDeleteAccountBody({ authProvider: 'PHONE' }, empty);
  assert.equal(r.ok, false);
  assert.ok(!r.ok && r.errors.password);
});

test('GOOGLE: exige el ID token de Google', () => {
  const g = { authProvider: 'GOOGLE' };
  assert.deepEqual(buildDeleteAccountBody(g, { ...empty, idToken: 'tok' }), {
    ok: true,
    body: { idToken: 'tok' },
  });
  const r = buildDeleteAccountBody(g, empty);
  assert.ok(!r.ok && r.errors.idToken);
});

test('GOOGLE no envía password', () => {
  const r = buildDeleteAccountBody({ authProvider: 'GOOGLE' }, { password: 'x', idToken: 'tok', code: '' });
  assert.deepEqual(r, { ok: true, body: { idToken: 'tok' } });
});

test('2FA: agrega code de 6 dígitos', () => {
  const u = { authProvider: 'EMAIL', twoFactorEnabled: true };
  assert.deepEqual(buildDeleteAccountBody(u, { ...empty, password: 'p', code: '123456' }), {
    ok: true,
    body: { password: 'p', code: '123456' },
  });
  for (const bad of ['', '12345', '1234567', 'abcdef']) {
    const r = buildDeleteAccountBody(u, { ...empty, password: 'p', code: bad });
    assert.ok(!r.ok && r.errors.code, bad);
  }
});

test('sin 2FA ignora code', () => {
  const r = buildDeleteAccountBody({ authProvider: 'EMAIL' }, { ...empty, password: 'p', code: '123456' });
  assert.deepEqual(r, { ok: true, body: { password: 'p' } });
});

test('errores HTTP', () => {
  const email = { authProvider: 'EMAIL' };
  assert.equal(deleteAccountError({ status: 401 }, email).field, 'password');
  const google = { authProvider: 'GOOGLE', twoFactorEnabled: true };
  assert.equal(deleteAccountError({ status: 401 }, google).field, 'idToken');
  const badCode = { status: 401, message: 'El código del autenticador no es válido' };
  assert.equal(deleteAccountError(badCode, google).field, 'code');
  assert.equal(deleteAccountError(badCode, google).message, badCode.message);
  const badPass = { status: 401, message: 'La contraseña no es correcta' };
  assert.equal(deleteAccountError(badPass, { ...email, twoFactorEnabled: true }).field, 'password');
  assert.equal(deleteAccountError({ status: 400 }, email).field, 'form');
  assert.match(deleteAccountError({ status: 403 }, email).message, /pasajero/);
  assert.equal(deleteAccountError({ status: 429, code: 'ACCOUNT_LOCKED', message: 'Espera 5 min' }, email).message, 'Espera 5 min');
  assert.match(deleteAccountError({ status: 429 }, email).message, /Demasiados/);
  assert.equal(deleteAccountError({ status: 423, message: 'Bloqueada' }, email).message, 'Bloqueada');
  assert.match(deleteAccountError({ status: 0 }, email).message, /conectar/);
  assert.match(deleteAccountError({ status: 500 }, email).message, /No se pudo eliminar/);
});
