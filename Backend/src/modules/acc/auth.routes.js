import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { requireAuth } from '../../middlewares/auth.js';
import { rateLimit } from '../../shared/rateLimit.js';
import { UnauthorizedError } from '../../shared/errors.js';
import { verifyGoogleIdToken } from './google.js';
import { schemas } from './schemas.js';
import * as authService from './auth.service.js';

// Autenticación y acceso (ACC-01 a ACC-04). Las rutas sensibles llevan
// límite por IP (convención de seguridad). Los mensajes de ingreso y
// recuperación son genéricos: no revelan si la cuenta existe.

export const authRouter = Router();

const limiter = rateLimit({ keyPrefix: 'auth' });

authRouter.post(
  '/register',
  limiter,
  validate({ body: schemas.registerEmail }),
  async (req, res, next) => {
    try {
      const { user } = await authService.registerWithEmail(req.validated.body);
      res.status(201).json({
        registered: true,
        message: 'Revisa tu correo para verificar la cuenta',
        userId: user.id,
      });
    } catch (err) {
      next(err);
    }
  },
);

authRouter.post(
  '/register/phone',
  limiter,
  validate({ body: schemas.registerPhone }),
  async (req, res, next) => {
    try {
      const { user } = await authService.registerWithPhone(req.validated.body);
      res.status(201).json({
        registered: true,
        message: 'Te enviamos un código por SMS para verificar la cuenta',
        userId: user.id,
      });
    } catch (err) {
      next(err);
    }
  },
);

authRouter.post('/google', limiter, validate({ body: schemas.google }), async (req, res, next) => {
  try {
    const result = await authService.registerOrLoginWithGoogle({
      idToken: req.validated.body.idToken,
      verifyGoogleIdToken,
    });
    res.status(result.isNew ? 201 : 200).json(result);
  } catch (err) {
    next(err);
  }
});

authRouter.post('/verify', limiter, validate({ body: schemas.verify }), async (req, res, next) => {
  try {
    const result = await authService.verifyAccount(req.validated.body);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

authRouter.post(
  '/resend-code',
  limiter,
  validate({ body: schemas.resendCode }),
  async (req, res, next) => {
    try {
      const result = await authService.resendCode(req.validated.body);
      res.json({
        sent: result.sent,
        message: 'Si la cuenta existe y no está verificada, enviamos un código nuevo',
      });
    } catch (err) {
      next(err);
    }
  },
);

authRouter.post('/login', limiter, validate({ body: schemas.login }), async (req, res, next) => {
  try {
    const result = await authService.login(req.validated.body);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

authRouter.post(
  '/2fa',
  limiter,
  validate({ body: schemas.twoFactorLogin }),
  async (req, res, next) => {
    try {
      const result = await authService.loginWithTwoFactor(req.validated.body);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

authRouter.post('/logout', requireAuth, async (req, res, next) => {
  try {
    if (req.auth.kind !== 'user')
      throw new UnauthorizedError('Los invitados no tienen sesión que cerrar');
    const result = await authService.logout(req.auth.session);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Recuperación de contraseña (ACC-04, C19, C20).
authRouter.post(
  '/password/forgot',
  limiter,
  validate({ body: schemas.forgotPassword }),
  async (req, res, next) => {
    try {
      await authService.requestPasswordReset(req.validated.body);
      res.json({ message: 'Si el correo tiene una cuenta verificada, te enviaremos un enlace' });
    } catch (err) {
      next(err);
    }
  },
);

// Página simple para fijar la nueva contraseña (C19). Si el token es válido
// muestra un formulario que envía JSON al POST de abajo.
authRouter.get('/password/reset', async (req, res, next) => {
  try {
    res.type('html').send(`<!doctype html>
<html lang="es">
  <head><meta charset="utf-8"><title>VoyBus · Nueva contraseña</title></head>
  <body style="font-family: system-ui; max-width: 24rem; margin: 3rem auto;">
    <h1>Nueva contraseña</h1>
    <form method="post" action="/api/v1/auth/password/reset" id="form">
      <input type="hidden" name="token" value="${String(req.query.token ?? '').replace(/[^a-f0-9]/g, '')}">
      <label>Contraseña nueva<br><input name="password" type="password" minlength="8" required></label><br><br>
      <label>Confirmar contraseña<br><input name="confirmPassword" type="password" required></label><br><br>
      <button type="submit">Guardar</button>
    </form>
    <pre id="out"></pre>
    <script>
      document.getElementById('form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(event.target).entries());
        const response = await fetch('/api/v1/auth/password/reset', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
        });
        document.getElementById('out').textContent = JSON.stringify(await response.json(), null, 2);
      });
    </script>
  </body>
</html>`);
  } catch (err) {
    next(err);
  }
});

authRouter.post(
  '/password/reset',
  limiter,
  validate({ body: schemas.resetPassword }),
  async (req, res, next) => {
    try {
      const result = await authService.resetPasswordWithToken(req.validated.body);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

// Cambio de contraseña autenticado (ACC-04, C18): la contraseña actual
// es obligatoria y sus errores cuentan para el mismo bloqueo del ingreso.
authRouter.post(
  '/password/change',
  requireAuth,
  validate({ body: schemas.changePassword }),
  async (req, res, next) => {
    try {
      if (req.auth.kind !== 'user') throw new UnauthorizedError('Debes iniciar sesión');
      const result = await authService.changePassword(req.auth.user, req.validated.body);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

authRouter.post(
  '/recovery/phone',
  limiter,
  validate({ body: schemas.phoneRecoveryRequest }),
  async (req, res, next) => {
    try {
      await authService.requestPhoneRecovery(req.validated.body);
      res.json({ message: 'Si el teléfono tiene una cuenta verificada, te enviaremos un código' });
    } catch (err) {
      next(err);
    }
  },
);

authRouter.post(
  '/recovery/phone/confirm',
  limiter,
  validate({ body: schemas.phoneRecoveryConfirm }),
  async (req, res, next) => {
    try {
      const result = await authService.confirmPhoneRecovery(req.validated.body);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

// Activación de cuenta de conductor (C07): llega por correo desde la
// gestión de conductores de la Fase 6.
authRouter.post(
  '/activate',
  limiter,
  validate({ body: schemas.activateDriver }),
  async (req, res, next) => {
    try {
      const result = await authService.activateDriver(req.validated.body);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

// Verificación en dos pasos (C13).
authRouter.post('/2fa/enable', requireAuth, async (req, res, next) => {
  try {
    const result = await authService.enableTwoFactor(req.auth.user);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

authRouter.post(
  '/2fa/confirm',
  requireAuth,
  validate({ body: schemas.twoFactorConfirm }),
  async (req, res, next) => {
    try {
      const result = await authService.confirmTwoFactor(req.auth.user, req.validated.body);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

authRouter.post(
  '/2fa/disable',
  requireAuth,
  validate({ body: schemas.twoFactorConfirm }),
  async (req, res, next) => {
    try {
      const result = await authService.disableTwoFactor(req.auth.user, req.validated.body);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);
