import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { schemas } from './schemas.js';
import * as service from './incidents.service.js';

// Incidencias y paraderos sin registro (ADM-04, ADM-05; C61, C73, C80).
export const incidentsRouter = Router();

incidentsRouter.get(
  '/incidents',
  validate({ query: schemas.listIncidentsQuery }),
  async (req, res, next) => {
    try {
      res.json(await service.listIncidents(req.validated.query));
    } catch (err) {
      next(err);
    }
  },
);

incidentsRouter.get('/incidents/:id', async (req, res, next) => {
  try {
    res.json(await service.getIncident(Number.parseInt(req.params.id, 10)));
  } catch (err) {
    next(err);
  }
});

incidentsRouter.post(
  '/incidents/:id/review',
  validate({ body: schemas.reviewIncident }),
  async (req, res, next) => {
    try {
      res.json(
        await service.reviewIncident(
          Number.parseInt(req.params.id, 10),
          req.validated.body,
          req.auth.user,
        ),
      );
    } catch (err) {
      next(err);
    }
  },
);

incidentsRouter.post(
  '/incidents/:id/resolve',
  validate({ body: schemas.reviewIncident }),
  async (req, res, next) => {
    try {
      res.json(
        await service.resolveIncident(
          Number.parseInt(req.params.id, 10),
          req.validated.body,
          req.auth.user,
        ),
      );
    } catch (err) {
      next(err);
    }
  },
);

incidentsRouter.post('/incidents/:id/notify-drivers', async (req, res, next) => {
  try {
    res.json(await service.notifyDrivers(Number.parseInt(req.params.id, 10), req.auth.user));
  } catch (err) {
    next(err);
  }
});

incidentsRouter.post('/incidents/:id/notify-passengers', async (req, res, next) => {
  try {
    res.json(await service.notifyPassengers(Number.parseInt(req.params.id, 10), req.auth.user));
  } catch (err) {
    next(err);
  }
});

incidentsRouter.get(
  '/trip-stops/unregistered',
  validate({ query: schemas.listQuery }),
  async (req, res, next) => {
    try {
      res.json(await service.listUnregisteredTripStops(req.validated.query));
    } catch (err) {
      next(err);
    }
  },
);

incidentsRouter.post('/trip-stops/:id/review', async (req, res, next) => {
  try {
    res.json(await service.reviewTripStop(Number.parseInt(req.params.id, 10), req.auth.user));
  } catch (err) {
    next(err);
  }
});
