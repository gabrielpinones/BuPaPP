import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { env } from '../config/env.js';
import { UPLOAD_NAME_BYTES } from '../config/constants.js';

// Fotos subidas (perfil, C22; incidencias, C61). Viven en
// uploads/<carpeta>/<idDueño>/<nombre>.jpg y se sirven desde /uploads solo con
// sesión: las ven su dueño y los administradores (middlewares/photoAccess.js).
// La carpeta del dueño es la que decide el permiso, así que no hace falta
// buscar la foto en la base. El nombre son 128 bits aleatorios: reemplazar la
// foto da una URL nueva, y una URL filtrada no basta sin la sesión del dueño.

export const UPLOADS_URL_PREFIX = '/uploads';

const PHOTO_PATH = new RegExp(
  `^/(?:profiles|incidents)/(\\d+)/[0-9a-f]{${UPLOAD_NAME_BYTES * 2}}\\.jpg$`,
);

export const uploadsRoot = () => path.resolve(process.cwd(), env.UPLOADS_DIR);

// Dueño de una foto según su ruta bajo /uploads (por ejemplo
// /profiles/7/<32 hex>.jpg → '7'), o null si la ruta no tiene esa forma.
export function photoOwnerId(photoPath) {
  return PHOTO_PATH.exec(photoPath)?.[1] ?? null;
}

// Escribe una foto (un pipeline de sharp ya listo para exportar) en
// uploads/<folder>/<ownerId>/ con un nombre aleatorio y devuelve su URL.
export async function writePhoto(folder, ownerId, pipeline) {
  const dir = path.join(uploadsRoot(), folder, String(ownerId));
  await fs.promises.mkdir(dir, { recursive: true });
  const name = `${randomBytes(UPLOAD_NAME_BYTES).toString('hex')}.jpg`;
  await pipeline.toFile(path.join(dir, name));
  return `${UPLOADS_URL_PREFIX}/${folder}/${ownerId}/${name}`;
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
