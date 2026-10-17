import { driverGpsRouter } from './routes.js';
import { liveAdminRouter, liveRouter } from './live.routes.js';

// Módulo de tiempo real y GPS (Fase 4): lotes de posiciones del conductor
// (C79), detección de paraderos (C03, C51), difusión Socket.IO y estado
// actual por REST (RED-03*, ADM-04).
export { driverGpsRouter, liveAdminRouter, liveRouter };
