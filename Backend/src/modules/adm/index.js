import { Router } from 'express';
import { requireAuth, requireRole } from '../../middlewares/auth.js';
import { accountsRouter } from './accounts.routes.js';
import { vehiclesRouter } from './vehicles.routes.js';
import { shiftsRouter } from './shifts.routes.js';
import { networkRouter } from './network.routes.js';
import { incidentsRouter } from './incidents.routes.js';
import { metricsRouter } from './metrics.routes.js';
import { monitorRouter } from './monitor.routes.js';

// ADM — administración (Fase 7): cuentas y conductores, vehículos, turnos y
// viajes, red, incidencias y revisión, monitoreo, métricas y configuración. Todo exige
// sesión de administrador (ADM-01 a ADM-06).
export function admRouter() {
  const router = Router();
  router.use(requireAuth, requireRole('ADMIN'));
  router.use(accountsRouter);
  router.use(vehiclesRouter);
  router.use(shiftsRouter);
  router.use(networkRouter);
  router.use(incidentsRouter);
  router.use(metricsRouter);
  router.use(monitorRouter);
  return router;
}
