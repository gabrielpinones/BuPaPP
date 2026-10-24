import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { schemas } from './schemas.js';
import * as service from './shifts.service.js';

// Turnos y viajes desde administración (ADM-01, ADM-03; C55, C75, C76).
export const shiftsRouter = Router();

shiftsRouter.get(
  '/shifts',
  validate({ query: schemas.listShiftsQuery }),
  async (req, res, next) => {
    try {
      res.json(await service.listShifts(req.validated.query));
    } catch (err) {
      next(err);
    }
  },
);

shiftsRouter.get('/shifts/:id', async (req, res, next) => {
  try {
    res.json(await service.getShift(Number.parseInt(req.params.id, 10)));
  } catch (err) {
    next(err);
  }
});

shiftsRouter.post('/shifts', validate({ body: schemas.createShift }), async (req, res, next) => {
  try {
    const shift = await service.createShift(req.validated.body, req.auth.user);
    res.status(201).json(shift);
  } catch (err) {
    next(err);
  }
});

shiftsRouter.put('/shifts/:id', validate({ body: schemas.updateShift }), async (req, res, next) => {
  try {
    res.json(
      await service.updateShift(
        Number.parseInt(req.params.id, 10),
        req.validated.body,
        req.auth.user,
      ),
    );
  } catch (err) {
    next(err);
  }
});

shiftsRouter.post('/shifts/:id/cancel', async (req, res, next) => {
  try {
    res.json(await service.cancelShift(Number.parseInt(req.params.id, 10), req.auth.user));
  } catch (err) {
    next(err);
  }
});

shiftsRouter.post(
  '/shifts/:id/trips',
  validate({ body: schemas.addTrip }),
  async (req, res, next) => {
    try {
      const trip = await service.addTrip(
        Number.parseInt(req.params.id, 10),
        req.validated.body,
        req.auth.user,
      );
      res.status(201).json(trip);
    } catch (err) {
      next(err);
    }
  },
);

shiftsRouter.post(
  '/shifts/:id/vehicle',
  validate({ body: schemas.reassignVehicle }),
  async (req, res, next) => {
    try {
      res.json(
        await service.reassignVehicle(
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

shiftsRouter.put('/trips/:id', validate({ body: schemas.updateTrip }), async (req, res, next) => {
  try {
    res.json(
      await service.updateTrip(
        Number.parseInt(req.params.id, 10),
        req.validated.body,
        req.auth.user,
      ),
    );
  } catch (err) {
    next(err);
  }
});

shiftsRouter.post('/trips/:id/cancel', async (req, res, next) => {
  try {
    res.json(await service.cancelTrip(Number.parseInt(req.params.id, 10), req.auth.user));
  } catch (err) {
    next(err);
  }
});
