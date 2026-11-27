import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { requireAuth } from '../../middlewares/auth.js';
import { LINK_RATE_LIMIT, STOP_REQUEST_RATE_LIMIT } from '../../config/constants.js';
import { AppError } from '../../shared/errors.js';
import { rateLimit } from '../../shared/rateLimit.js';
import { schemas } from './schemas.js';
import * as viaService from './service.js';
import { parseId } from '../../shared/params.js';

// VIA-01 a VIA-03: vincularse, desvincularse, solicitar y cancelar parada,
// y consultar el estado de la vinculación al reconectar. Acepta cuentas de
// pasajero y sesiones de invitado (C06).
export const viaRouter = Router();

function principalKey(req) {
  return req.auth.kind === 'guest'
    ? `guest:${req.auth.guestSessionId}`
    : `user:${req.auth.user.id}`;
}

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
// Además de la IP, los fallos cuentan por sesión (cuenta o invitado): una misma sesión
// usada desde muchas direcciones no recorre el espacio de códigos repartiendo los intentos.
const linkSessionLimiter = rateLimit({
  keyPrefix: 'links-session',
  maxRequests: LINK_RATE_LIMIT.MAX_FAILURES,
  countFailuresOnly: true,
  keyBy: principalKey,
});

// Crear y cancelar solicitudes: tope por sesión (cuenta o invitado), no por IP,
// porque varios pasajeros de un mismo bus comparten la de la red móvil.
const stopRequestLimiter = rateLimit({
  keyPrefix: 'stop-requests',
  maxRequests: STOP_REQUEST_RATE_LIMIT.MAX_REQUESTS,
  keyBy: principalKey,
});

viaRouter.post(
  '/links',
  requireAuth,
  validate({ body: schemas.createLinkage }),
  linkAttemptLimiter,
  linkSessionLimiter,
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

// Va antes de /links/:id para que «preview» no se lea como un id.
viaRouter.get(
  '/links/preview',
  requireAuth,
  validate({ query: schemas.previewLinkage }),
  linkAttemptLimiter,
  linkSessionLimiter,
  async (req, res, next) => {
    try {
      res.json(await viaService.previewLinkage({ linkCode: req.validated.query.linkCode }));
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
        linkageId: parseId(req.params.id),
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
        linkageId: parseId(req.params.id),
      }),
    );
  } catch (err) {
    next(err);
  }
});

viaRouter.post(
  '/links/:id/stop-requests',
  requireAuth,
  stopRequestLimiter,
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
        linkageId: parseId(req.params.id),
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
  stopRequestLimiter,
  async (req, res, next) => {
    try {
      res.json(
        await viaService.cancelStopRequest({
          auth: authScope(req),
          linkageId: parseId(req.params.id),
          requestId: parseId(req.params.requestId),
        }),
      );
    } catch (err) {
      next(err);
    }
  },
);
