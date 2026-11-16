import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { createApp } from '../src/app.js';
import { requirePhotoAccess } from '../src/middlewares/photoAccess.js';
import { photoOwnerId, removePhoto, uploadsRoot, writePhoto } from '../src/shared/uploads.js';

// Fotos subidas: carpeta del dueño y nombre aleatorio de 128 bits en
// uploads/<carpeta>/<idDueño>/, borrado seguro, y acceso solo con sesión para
// el dueño y los administradores. El nombre por id (<id>.jpg) permitía bajar
// las fotos de todos recorriendo ids.

const NAME = 'a'.repeat(32);
const URL_PATTERN = /^\/uploads\/probe\/7\/[0-9a-f]{32}\.jpg$/;
const pipeline = () =>
  sharp({ create: { width: 8, height: 8, channels: 3, background: '#cc3333' } }).jpeg();
const fileOf = (photoUrl) => path.join(uploadsRoot(), photoUrl.slice('/uploads/'.length));
const outside = path.join(os.tmpdir(), `voybus-fuera-${process.pid}.txt`);

afterEach(() => {
  fs.rmSync(outside, { force: true });
});

describe('writePhoto', () => {
  it('guarda la foto en la carpeta de su dueño con un nombre aleatorio y devuelve su URL', async () => {
    const first = await writePhoto('probe', 7, pipeline());
    const second = await writePhoto('probe', 7, pipeline());
    expect(first).toMatch(URL_PATTERN);
    expect(second).toMatch(URL_PATTERN);
    expect(second).not.toBe(first);
    expect(fs.existsSync(fileOf(first))).toBe(true);
    expect(fs.existsSync(fileOf(second))).toBe(true);
  });
});

describe('photoOwnerId', () => {
  it('lee el dueño de la ruta de una foto y rechaza cualquier otra forma', () => {
    expect(photoOwnerId(`/profiles/7/${NAME}.jpg`)).toBe('7');
    expect(photoOwnerId(`/incidents/120/${NAME}.jpg`)).toBe('120');

    for (const invalid of [
      `/profiles/7.jpg`,
      `/profiles/${NAME}.jpg`,
      `/profiles/7/${NAME}.png`,
      `/profiles/7/${'a'.repeat(31)}.jpg`,
      `/profiles/7/${NAME}.jpg/`,
      `/profiles/7/../8/${NAME}.jpg`,
      `/profiles/%37/${NAME}.jpg`,
      `/profiles/-7/${NAME}.jpg`,
      `/otra/7/${NAME}.jpg`,
      `/profiles/7/`,
      `/`,
      '',
    ]) {
      expect(photoOwnerId(invalid), invalid).toBeNull();
    }
  });
});

describe('requirePhotoAccess', () => {
  const run = (auth, photoPath) => {
    const next = vi.fn();
    requirePhotoAccess({ auth, path: photoPath }, {}, next);
    return next.mock.calls[0][0];
  };
  const photoPath = `/profiles/7/${NAME}.jpg`;

  it('deja pasar al dueño y a cualquier administrador', () => {
    expect(run({ kind: 'user', role: 'PASSENGER', userId: 7 }, photoPath)).toBeUndefined();
    expect(run({ kind: 'user', role: 'DRIVER', userId: 7 }, photoPath)).toBeUndefined();
    expect(run({ kind: 'user', role: 'ADMIN', userId: 1 }, photoPath)).toBeUndefined();
  });

  it('para cualquier otro la foto no existe (404), invitados incluidos', () => {
    for (const auth of [
      { kind: 'user', role: 'PASSENGER', userId: 8 },
      { kind: 'user', role: 'DRIVER', userId: 17 },
      { kind: 'guest', role: 'GUEST', guestSessionId: 7 },
    ]) {
      expect(run(auth, photoPath)).toMatchObject({ status: 404, code: 'NOT_FOUND' });
    }
  });

  it('una ruta con otra forma es 404 aunque la pida un administrador', () => {
    const admin = { kind: 'user', role: 'ADMIN', userId: 1 };
    for (const invalid of ['/profiles/7.jpg', `/profiles/7/../8/${NAME}.jpg`, '/', '/profiles/']) {
      expect(run(admin, invalid), invalid).toMatchObject({ status: 404 });
    }
  });
});

describe('removePhoto', () => {
  it('borra la foto, y repetirlo o pasar una URL vacía no falla', async () => {
    const photoUrl = await writePhoto('probe', 7, pipeline());
    await removePhoto(photoUrl);
    expect(fs.existsSync(fileOf(photoUrl))).toBe(false);
    await expect(removePhoto(photoUrl)).resolves.toBeUndefined();
    await expect(removePhoto(null)).resolves.toBeUndefined();
  });

  it('no toca archivos fuera de la carpeta de subidas', async () => {
    fs.writeFileSync(outside, 'no me borres');
    await removePhoto(`/uploads/../${path.basename(outside)}`);
    await removePhoto(outside);
    expect(fs.existsSync(outside)).toBe(true);
  });
});

describe('servidor de /uploads', () => {
  const agent = () => request(createApp());

  it('exige sesión: sin ella ninguna ruta responde, ni siquiera las carpetas', async () => {
    const photoUrl = await writePhoto('probe', 7, pipeline());
    for (const url of [photoUrl, '/uploads', '/uploads/', '/uploads/probe', '/uploads/probe/7/']) {
      expect((await agent().get(url)).status, url).toBe(401);
    }
  });
});
