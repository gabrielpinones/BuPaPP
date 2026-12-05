import { Router } from 'express';
import { requireAuth, requireRole } from '../../middlewares/auth.js';
import * as liveService from './live.service.js';
import { parseId } from '../../shared/params.js';

// Estado actual por REST al reconectar (doc 2.2): los mapas no hacen polling
// (C05), así que el cliente pide las posiciones al volver a entrar.
// RED-03* lo usa el invitado (sesión de invitado válida) y ADM-04 el admin.
export const liveRouter = Router();

liveRouter.get('/lines/:id/live', requireAuth, async (req, res, next) => {
  try {
    const result = await liveService.lineLive(parseId(req.params.id));
    res.json(result);
  } catch (err) {
    next(err);
  }
});

export const liveAdminRouter = Router();

liveAdminRouter.get('/live', requireAuth, requireRole('ADMIN'), async (_req, res, next) => {
  try {
    res.json(await liveService.operationLive());
  } catch (err) {
    next(err);
  }
});
