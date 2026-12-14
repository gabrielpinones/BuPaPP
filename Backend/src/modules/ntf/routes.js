import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { requireAuth } from '../../middlewares/auth.js';
import { rateLimit } from '../../shared/rateLimit.js';
import { schemas } from './schemas.js';
import * as inbox from './inbox.service.js';

// Avisos (NTF-01 a NTF-03) y tokens de push (C02). Aceptan cuentas e
// invitados (C06): el invitado recibe los avisos de su viaje actual.
export const ntfRouter = Router();

function authScope(req) {
  return req.auth.kind === 'guest'
    ? { kind: 'guest', guestSessionId: req.auth.guestSessionId }
    : { kind: 'user', userId: req.auth.user.id, sessionId: req.auth.session.id };
}

ntfRouter.get(
  '/notifications',
  requireAuth,
  validate({ query: schemas.listQuery }),
  async (req, res, next) => {
    try {
      res.json(await inbox.listNotifications(authScope(req), req.validated.query));
    } catch (err) {
      next(err);
    }
  },
);

ntfRouter.post('/notifications/read-all', requireAuth, async (req, res, next) => {
  try {
    res.json(await inbox.markAllAsRead(authScope(req)));
  } catch (err) {
    next(err);
  }
});

ntfRouter.post(
  '/notifications/:id/read',
  requireAuth,
  validate({ params: schemas.idParams }),
  async (req, res, next) => {
    try {
      res.json(await inbox.markAsRead(authScope(req), req.validated.params.id));
    } catch (err) {
      next(err);
    }
  },
);

ntfRouter.delete(
  '/notifications/:id',
  requireAuth,
  validate({ params: schemas.idParams }),
  async (req, res, next) => {
    try {
      res.json(await inbox.deleteNotification(authScope(req), req.validated.params.id));
    } catch (err) {
      next(err);
    }
  },
);

ntfRouter.post(
  '/push-tokens',
  requireAuth,
  rateLimit({ keyPrefix: 'push-tokens' }),
  validate({ body: schemas.registerToken }),
  async (req, res, next) => {
    try {
      res.status(201).json(await inbox.registerPushToken(authScope(req), req.validated.body));
    } catch (err) {
      next(err);
    }
  },
);

ntfRouter.delete('/push-tokens/:token', requireAuth, async (req, res, next) => {
  try {
    res.json(await inbox.removePushToken(authScope(req), req.params.token));
  } catch (err) {
    next(err);
  }
});
