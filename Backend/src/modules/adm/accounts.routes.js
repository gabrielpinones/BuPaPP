import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { isForceRequested } from '../../shared/force.js';
import { schemas } from './schemas.js';
import * as service from './accounts.service.js';

// Conductores y cuentas (ADM-02; C07, C13, C26, C71, C72).
export const accountsRouter = Router();

accountsRouter.get(
  '/drivers',
  validate({ query: schemas.listDriversQuery }),
  async (req, res, next) => {
    try {
      res.json(await service.listDrivers(req.validated.query));
    } catch (err) {
      next(err);
    }
  },
);

accountsRouter.get('/drivers/:id', async (req, res, next) => {
  try {
    res.json(await service.getDriver(Number.parseInt(req.params.id, 10)));
  } catch (err) {
    next(err);
  }
});

accountsRouter.post(
  '/drivers',
  validate({ body: schemas.createDriver }),
  async (req, res, next) => {
    try {
      const driver = await service.createDriver(req.validated.body, req.auth.user);
      res.status(201).json(driver);
    } catch (err) {
      next(err);
    }
  },
);

accountsRouter.patch(
  '/drivers/:id',
  validate({ body: schemas.updateDriver }),
  async (req, res, next) => {
    try {
      res.json(await service.updateDriver(Number.parseInt(req.params.id, 10), req.validated.body));
    } catch (err) {
      next(err);
    }
  },
);

accountsRouter.post('/drivers/:id/resend-activation', async (req, res, next) => {
  try {
    res.json(
      await service.resendDriverActivation(Number.parseInt(req.params.id, 10), req.auth.user),
    );
  } catch (err) {
    next(err);
  }
});

// Solo el texto `true` confirma la cancelación en cascada: `force=false` o
// cualquier otro valor se trata como ausente.
accountsRouter.post('/users/:id/disable', async (req, res, next) => {
  try {
    res.json(
      await service.setUserEnabled(
        Number.parseInt(req.params.id, 10),
        false,
        { force: isForceRequested(req) },
        req.auth.user,
      ),
    );
  } catch (err) {
    next(err);
  }
});

accountsRouter.post('/users/:id/enable', async (req, res, next) => {
  try {
    res.json(
      await service.setUserEnabled(Number.parseInt(req.params.id, 10), true, {}, req.auth.user),
    );
  } catch (err) {
    next(err);
  }
});

accountsRouter.post('/users/:id/reset-2fa', async (req, res, next) => {
  try {
    res.json(await service.resetTwoFactor(Number.parseInt(req.params.id, 10), req.auth.user));
  } catch (err) {
    next(err);
  }
});
