import { Router } from 'express';
import { authRouter } from './auth.routes.js';
import { meRouter } from './me.routes.js';
import { guestRouter } from './guest.routes.js';

// Módulo ACC — acceso y cuentas. Se monta bajo /api/v1.
export function accRouter() {
  const router = Router();
  router.use('/auth', authRouter);
  router.use('/me', meRouter);
  router.use('/guest', guestRouter);
  return router;
}
