import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { createApp } from '../src/app.js';
import { removePhoto, uploadsRoot, writePhoto } from '../src/shared/uploads.js';

// Fotos subidas: nombre aleatorio de 128 bits en uploads/<carpeta>/, borrado
// seguro y servidor estático sin índices. La ruta antigua (<id>.jpg) permitía
// bajar las fotos de todos recorriendo ids.

const URL_PATTERN = /^\/uploads\/probe\/[0-9a-f]{32}\.jpg$/;
const pipeline = () =>
  sharp({ create: { width: 8, height: 8, channels: 3, background: '#cc3333' } }).jpeg();
const fileOf = (photoUrl) => path.join(uploadsRoot(), photoUrl.slice('/uploads/'.length));
const outside = path.join(os.tmpdir(), `voybus-fuera-${process.pid}.txt`);

afterEach(() => {
  fs.rmSync(outside, { force: true });
});

describe('writePhoto', () => {
  it('guarda la foto con un nombre aleatorio y devuelve su URL', async () => {
    const first = await writePhoto('probe', pipeline());
    const second = await writePhoto('probe', pipeline());
    expect(first).toMatch(URL_PATTERN);
    expect(second).toMatch(URL_PATTERN);
    expect(second).not.toBe(first);
    expect(fs.existsSync(fileOf(first))).toBe(true);
    expect(fs.existsSync(fileOf(second))).toBe(true);
  });
});

describe('removePhoto', () => {
  it('borra la foto, y repetirlo o pasar una URL vacía no falla', async () => {
    const photoUrl = await writePhoto('probe', pipeline());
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

  it('sirve la foto por su URL y no lista carpetas', async () => {
    const photoUrl = await writePhoto('probe', pipeline());
    const served = await agent().get(photoUrl);
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toMatch(/image\/jpeg/);
    expect(served.headers['x-content-type-options']).toBe('nosniff');

    for (const folder of ['/uploads', '/uploads/', '/uploads/probe', '/uploads/probe/']) {
      expect((await agent().get(folder)).status).toBe(404);
    }
  });
});
