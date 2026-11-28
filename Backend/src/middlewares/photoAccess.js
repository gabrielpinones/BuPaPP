import { NotFoundError } from '../shared/errors.js';
import { photoOwnerId } from '../shared/uploads.js';

// Acceso a /uploads, después de requireAuth: ve una foto su dueño (la carpeta
// con su id, ver shared/uploads.js) y cualquier administrador. Para el resto,
// incluidos los invitados, la foto no existe (404): no se revela si hay una
// foto en esa ruta. Las rutas que no tienen la forma exacta de una foto también
// dan 404, así que nada de `..` ni de carpetas llega a express.static.
export function requirePhotoAccess(req, _res, next) {
  const ownerId = photoOwnerId(req.path);
  const { auth } = req;
  const allowed =
    ownerId !== null &&
    auth.kind === 'user' &&
    (auth.role === 'ADMIN' || String(auth.userId) === ownerId);
  next(allowed ? undefined : new NotFoundError('La foto no existe'));
}
