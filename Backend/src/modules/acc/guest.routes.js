import { Router } from 'express';
import { rateLimit } from '../../shared/rateLimit.js';
import { createGuestSession } from './guest.service.js';

// Acceso como invitado (C06): la app crea una sesión temporal sin registro.
export const guestRouter = Router();

guestRouter.post('/sessions', rateLimit({ keyPrefix: 'guest' }), async (req, res, next) => {
  try {
    const result = await createGuestSession();
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});
