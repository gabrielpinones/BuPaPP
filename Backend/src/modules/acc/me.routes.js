import { Router } from 'express';
import multer from 'multer';
import { PROFILE_PHOTO } from '../../config/constants.js';
import { validate } from '../../middlewares/validate.js';
import { requireAuth } from '../../middlewares/auth.js';
import { rateLimit } from '../../shared/rateLimit.js';
import { ForbiddenError, ValidationError } from '../../shared/errors.js';
import { schemas } from './schemas.js';
import * as profileService from './profile.service.js';
import { deleteOwnAccount } from './account.service.js';
import { verifyGoogleIdToken } from './google.js';
import { listHistory } from './history.service.js';
import { parseId } from '../../shared/params.js';

// Perfil, preferencias, favoritos e historial (ACC-05 a ACC-07).
// Todo requiere cuenta: el invitado queda fuera (C25, ACC-07).

export const meRouter = Router();

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: PROFILE_PHOTO.MAX_BYTES },
});

meRouter.use(requireAuth, (req, _res, next) => {
  if (req.auth.kind !== 'user') return next(new ForbiddenError('Esta sección requiere una cuenta'));
  return next();
});

meRouter.get('/', (req, res) => {
  res.json(profileService.profileOf(req.auth.user));
});

meRouter.patch('/', validate({ body: schemas.profileUpdate }), async (req, res, next) => {
  try {
    const profile = await profileService.updateProfile(req.auth.user, req.validated.body);
    res.json(profile);
  } catch (err) {
    next(err);
  }
});

meRouter.post('/photo', (req, res, next) => {
  photoUpload.single('photo')(req, res, (err) => {
    if (err) {
      const message =
        err.code === 'LIMIT_FILE_SIZE'
          ? 'La foto supera el tamaño máximo (2 MB)'
          : 'No se pudo leer la foto';
      return next(new ValidationError(message));
    }
    if (!req.file) return next(new ValidationError('Envía la foto en el campo "photo"'));
    return profileService
      .saveProfilePhoto(req.auth.user, req.file.buffer)
      .then((profile) => res.json(profile))
      .catch(next);
  });
});

meRouter.delete('/photo', async (req, res, next) => {
  try {
    const profile = await profileService.removeProfilePhoto(req.auth.user);
    res.json(profile);
  } catch (err) {
    next(err);
  }
});

// Eliminar la cuenta propia (solo pasajero). La contraseña y el código 2FA cuentan en
// el bloqueo del ingreso; además, un tope por IP de intentos fallidos.
const deleteLimiter = rateLimit({ keyPrefix: 'me-delete', countFailuresOnly: true });
meRouter.delete(
  '/',
  deleteLimiter,
  validate({ body: schemas.accountDeletion }),
  async (req, res, next) => {
    try {
      await deleteOwnAccount(req.auth.user, req.validated.body, { verifyGoogleIdToken });
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  },
);

// Cambio de correo (C24): el nuevo se verifica antes de reemplazar al anterior.
// Un solo cupo por IP para pedir y confirmar; el resto del control es por cuenta.
const emailLimiter = rateLimit({ keyPrefix: 'me-email' });
meRouter.put(
  '/email',
  emailLimiter,
  validate({ body: schemas.emailChangeRequest }),
  async (req, res, next) => {
    try {
      const result = await profileService.requestEmailChange(req.auth.user, req.validated.body);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

meRouter.post(
  '/email/verify',
  emailLimiter,
  validate({ body: schemas.emailChangeVerify }),
  async (req, res, next) => {
    try {
      const profile = await profileService.confirmEmailChange(req.auth.user, req.validated.body);
      res.json(profile);
    } catch (err) {
      next(err);
    }
  },
);

meRouter.get('/preferences', async (req, res, next) => {
  try {
    const preferences = await profileService.getPreferences(req.auth.user);
    res.json(preferences);
  } catch (err) {
    next(err);
  }
});

meRouter.put('/preferences', validate({ body: schemas.preferences }), async (req, res, next) => {
  try {
    const preferences = await profileService.updatePreferences(req.auth.user, req.validated.body);
    res.json(preferences);
  } catch (err) {
    next(err);
  }
});

meRouter.get('/favorites', async (req, res, next) => {
  try {
    const favorites = await profileService.listFavorites(req.auth.user);
    res.json(favorites);
  } catch (err) {
    next(err);
  }
});

meRouter.put('/favorites/lines/:lineId', async (req, res, next) => {
  try {
    const result = await profileService.addFavoriteLine(req.auth.user, parseId(req.params.lineId));
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

meRouter.delete('/favorites/lines/:lineId', async (req, res, next) => {
  try {
    const result = await profileService.removeFavoriteLine(
      req.auth.user,
      parseId(req.params.lineId),
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

meRouter.put('/favorites/stops/:stopId', async (req, res, next) => {
  try {
    const result = await profileService.addFavoriteStop(req.auth.user, parseId(req.params.stopId));
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

meRouter.delete('/favorites/stops/:stopId', async (req, res, next) => {
  try {
    const result = await profileService.removeFavoriteStop(
      req.auth.user,
      parseId(req.params.stopId),
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

meRouter.get('/history', validate({ query: schemas.historyQuery }), async (req, res, next) => {
  try {
    const history = await listHistory(req.auth.user, req.validated.query);
    res.json(history);
  } catch (err) {
    next(err);
  }
});
