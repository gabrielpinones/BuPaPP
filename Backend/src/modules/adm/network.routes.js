import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { schemas } from './schemas.js';
import { isForceRequested } from '../../shared/force.js';
import * as service from './network.service.js';
import { createStop, deleteStop, listAdminStops, updateStop } from './stops.service.js';
import { parseId } from '../../shared/params.js';

// Gestión del catálogo de red (ADM-01; C35, C36, C40, C65–C69). La suspensión
// y reactivación de líneas (C37) quedó en /api/v1/admin del módulo RED.
export const networkRouter = Router();

networkRouter.post('/lines', validate({ body: schemas.createLine }), async (req, res, next) => {
  try {
    res.status(201).json(await service.createLine(req.validated.body));
  } catch (err) {
    next(err);
  }
});

networkRouter.patch(
  '/lines/:id',
  validate({ body: schemas.updateLine }),
  async (req, res, next) => {
    try {
      res.json(await service.updateLine(parseId(req.params.id), req.validated.body));
    } catch (err) {
      next(err);
    }
  },
);

networkRouter.post('/lines/:id/deactivate', async (req, res, next) => {
  try {
    res.json(
      await service.deactivateLine(
        parseId(req.params.id),
        {
          force: isForceRequested(req),
        },
        req.auth.user,
      ),
    );
  } catch (err) {
    next(err);
  }
});

networkRouter.delete('/lines/:id', async (req, res, next) => {
  try {
    res.json(await service.deleteLine(parseId(req.params.id)));
  } catch (err) {
    next(err);
  }
});

networkRouter.get('/stops', async (_req, res, next) => {
  try {
    res.json(await listAdminStops());
  } catch (err) {
    next(err);
  }
});

networkRouter.post('/stops', validate({ body: schemas.createStop }), async (req, res, next) => {
  try {
    res.status(201).json(await createStop(req.validated.body));
  } catch (err) {
    next(err);
  }
});

networkRouter.patch(
  '/stops/:id',
  validate({ body: schemas.updateStop }),
  async (req, res, next) => {
    try {
      res.json(await updateStop(parseId(req.params.id), req.validated.body));
    } catch (err) {
      next(err);
    }
  },
);

networkRouter.delete('/stops/:id', async (req, res, next) => {
  try {
    res.json(await deleteStop(parseId(req.params.id)));
  } catch (err) {
    next(err);
  }
});

networkRouter.post('/routes', validate({ body: schemas.createRoute }), async (req, res, next) => {
  try {
    res.status(201).json(await service.createRoute(req.validated.body, req.auth.user));
  } catch (err) {
    next(err);
  }
});

networkRouter.put(
  '/routes/:id',
  validate({ body: schemas.updateRoute }),
  async (req, res, next) => {
    try {
      res.json(
        await service.updateRoute(parseId(req.params.id), req.validated.body, req.auth.user),
      );
    } catch (err) {
      next(err);
    }
  },
);

networkRouter.post('/routes/:id/deactivate', async (req, res, next) => {
  try {
    res.json(
      await service.deactivateRoute(
        parseId(req.params.id),
        { force: isForceRequested(req) },
        req.auth.user,
      ),
    );
  } catch (err) {
    next(err);
  }
});

networkRouter.post('/routes/:id/reactivate', async (req, res, next) => {
  try {
    res.json(await service.reactivateRoute(parseId(req.params.id), req.auth.user));
  } catch (err) {
    next(err);
  }
});

networkRouter.delete('/routes/:id', async (req, res, next) => {
  try {
    res.json(await service.deleteRoute(parseId(req.params.id)));
  } catch (err) {
    next(err);
  }
});
