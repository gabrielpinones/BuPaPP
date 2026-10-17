import { Router } from 'express';
import multer from 'multer';
import { requireAuth, requireRole } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import { ValidationError } from '../../shared/errors.js';
import { schemas } from './schemas.js';
import * as vehService from './service.js';

// Conductor: turnos, viajes, estado del vehículo e incidencias (VEH-01,
// VEH-03). Todo el router exige rol DRIVER y operaciones solo sobre los
// turnos y viajes propios.
export const driverRouter = Router();

driverRouter.use(requireAuth, requireRole('DRIVER'));

driverRouter.get('/shifts', validate({ query: schemas.listShifts }), async (req, res, next) => {
  try {
    res.json(await vehService.listShifts(req.auth.user.id, req.validated.query));
  } catch (err) {
    next(err);
  }
});

driverRouter.get('/shifts/:id', async (req, res, next) => {
  try {
    res.json(await vehService.getShift(req.auth.user.id, Number.parseInt(req.params.id, 10)));
  } catch (err) {
    next(err);
  }
});

driverRouter.post(
  '/shifts/:id/start',
  validate({ body: schemas.startShift }),
  async (req, res, next) => {
    try {
      res.json(
        await vehService.startShift(
          req.auth.user.id,
          Number.parseInt(req.params.id, 10),
          req.validated.body,
        ),
      );
    } catch (err) {
      next(err);
    }
  },
);

driverRouter.post('/shifts/:id/finish', async (req, res, next) => {
  try {
    res.json(await vehService.finishShift(req.auth.user.id, Number.parseInt(req.params.id, 10)));
  } catch (err) {
    next(err);
  }
});

driverRouter.post(
  '/shifts/:id/vehicle-status',
  validate({ body: schemas.vehicleStatus }),
  async (req, res, next) => {
    try {
      res.json(
        await vehService.setVehicleStatus(
          req.auth.user.id,
          Number.parseInt(req.params.id, 10),
          req.validated.body,
        ),
      );
    } catch (err) {
      next(err);
    }
  },
);

driverRouter.put(
  '/shifts/:id/justification',
  validate({ body: schemas.justification }),
  async (req, res, next) => {
    try {
      res.json(
        await vehService.setJustification(
          req.auth.user.id,
          Number.parseInt(req.params.id, 10),
          req.validated.body,
        ),
      );
    } catch (err) {
      next(err);
    }
  },
);

driverRouter.post('/trips/:id/start', async (req, res, next) => {
  try {
    res.json(await vehService.startTrip(req.auth.user.id, Number.parseInt(req.params.id, 10)));
  } catch (err) {
    next(err);
  }
});

driverRouter.post(
  '/trips/:id/finish',
  validate({ body: schemas.finishTrip }),
  async (req, res, next) => {
    try {
      res.json(
        await vehService.finishTrip(
          req.auth.user.id,
          Number.parseInt(req.params.id, 10),
          req.validated.body,
        ),
      );
    } catch (err) {
      next(err);
    }
  },
);

// Incidencias (C61): campos de texto más foto opcional (JPG/PNG, 5 MB).
const incidentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 6 * 1024 * 1024 },
});

driverRouter.post('/incidents', incidentUpload.single('photo'), (req, res, next) => {
  // Los campos de texto llegan con el multipart; los valida zod aquí.
  const parsed = schemas.incident.safeParse(req.body);
  if (!parsed.success) {
    return next(new ValidationError('Datos de la incidencia no válidos', parsed.error.issues));
  }
  vehService
    .createIncident(req.auth.user.id, {
      ...parsed.data,
      photoBuffer: req.file?.buffer ?? null,
    })
    .then((incident) => res.status(201).json(incident))
    .catch(next);
});
