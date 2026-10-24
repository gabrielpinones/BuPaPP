import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { requireAuth } from '../../middlewares/auth.js';
import { LINK_RATE_LIMIT } from '../../config/constants.js';
import { AppError } from '../../shared/errors.js';
import { rateLimit } from '../../shared/rateLimit.js';
import { schemas } from './schemas.js';
import * as viaService from './service.js';

// VIA-01 a VIA-03: vincularse, desvincularse, solicitar y cancelar parada,
// y consultar el estado de la vinculación al reconectar. Acepta cuentas de
// pasajero y sesiones de invitado (C06).
export const viaRouter = Router();

function authScope(req) {
  return req.auth.kind === 'guest'
    ? { kind: 'guest', guestSessionId: req.auth.guestSessionId }
    : { kind: 'user', userId: req.auth.user.id };
}

// Va después de autenticar y validar: solo cuentan los intentos bien formados
// de quien tiene sesión, y los aciertos no gastan cupo.
const linkAttemptLimiter = rateLimit({
  keyPrefix: 'links',
  maxRequests: LINK_RATE_LIMIT.MAX_FAILURES,
  countFailuresOnly: true,
});

viaRouter.post(
  '/links',
  requireAuth,
  validate({ body: schemas.createLinkage }),
  linkAttemptLimiter,
  async (req, res, next) => {
    try {
      const result = await viaService.createLinkage({
        auth: authScope(req),
        linkCode: req.body.linkCode,
        method: req.body.method,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  },
);

viaRouter.get('/links/:id', requireAuth, async (req, res, next) => {
  try {
    res.json(
      await viaService.getLinkageState({
        auth: authScope(req),
        linkageId: Number.parseInt(req.params.id, 10),
      }),
    );
  } catch (err) {
    next(err);
  }
});

viaRouter.post('/links/:id/unlink', requireAuth, async (req, res, next) => {
  try {
    res.json(
      await viaService.unlink({
        auth: authScope(req),
        linkageId: Number.parseInt(req.params.id, 10),
      }),
    );
  } catch (err) {
    next(err);
  }
});

viaRouter.post(
  '/links/:id/stop-requests',
  requireAuth,
  validate({ body: schemas.createStopRequest }),
  async (req, res, next) => {
    try {
      const idempotencyKey = req.get('Idempotency-Key');
      if (!idempotencyKey) {
        throw new AppError(
          400,
          'IDEMPOTENCY_KEY_REQUIRED',
          'La solicitud exige el header Idempotency-Key (C50)',
        );
      }
      const parsed = schemas.idempotencyKey.safeParse(idempotencyKey);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Idempotency-Key no válida',
          parsed.error.issues,
        );
      }
      const result = await viaService.createStopRequest({
        auth: authScope(req),
        linkageId: Number.parseInt(req.params.id, 10),
        stopId: req.body.stopId,
        idempotencyKey: parsed.data,
      });
      res.status(result.duplicated ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  },
);

viaRouter.post(
  '/links/:id/stop-requests/:requestId/cancel',
  requireAuth,
  async (req, res, next) => {
    try {
      res.json(
        await viaService.cancelStopRequest({
          auth: authScope(req),
          linkageId: Number.parseInt(req.params.id, 10),
          requestId: Number.parseInt(req.params.requestId, 10),
        }),
      );
    } catch (err) {
      next(err);
    }
  },
);
