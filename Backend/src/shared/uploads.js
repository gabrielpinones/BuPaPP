import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { env } from '../config/env.js';
import { UPLOAD_NAME_BYTES } from '../config/constants.js';

// Fotos subidas (perfil, C22; incidencias, C61). Se sirven como estáticas desde
// /uploads para que la app las muestre sin cabecera de autorización, así que el
// secreto de cada foto es su nombre: 128 bits aleatorios, imposibles de recorrer
// (un id secuencial permitía bajar las fotos de todos). La URL solo la reciben
// quienes ya pueden ver la foto, y reemplazar o quitar la imagen la invalida.

export const UPLOADS_URL_PREFIX = '/uploads';

export const uploadsRoot = () => path.resolve(process.cwd(), env.UPLOADS_DIR);

// Escribe una foto (un pipeline de sharp ya listo para exportar) en
// uploads/<folder>/ con un nombre aleatorio y devuelve su URL pública.
export async function writePhoto(folder, pipeline) {
  const dir = path.join(uploadsRoot(), folder);
  await fs.promises.mkdir(dir, { recursive: true });
  const name = `${randomBytes(UPLOAD_NAME_BYTES).toString('hex')}.jpg`;
  await pipeline.toFile(path.join(dir, name));
  return `${UPLOADS_URL_PREFIX}/${folder}/${name}`;
}

// Borra el archivo de una URL de foto. Ignora lo que no apunte dentro de la
// carpeta de subidas, aunque el valor guardado en la base fuera otro.
export async function removePhoto(photoUrl) {
  if (!photoUrl?.startsWith(`${UPLOADS_URL_PREFIX}/`)) return;
  const root = uploadsRoot();
  const filePath = path.resolve(root, photoUrl.slice(UPLOADS_URL_PREFIX.length + 1));
  if (!filePath.startsWith(root + path.sep)) return;
  await fs.promises.rm(filePath, { force: true });
}
