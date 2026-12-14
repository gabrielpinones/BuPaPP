import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { requireAuth, requireUserAccount } from '../../middlewares/auth.js';
import { rateLimit } from '../../shared/rateLimit.js';
import { UnauthorizedError } from '../../shared/errors.js';
import { verifyGoogleIdToken } from './google.js';
import { schemas } from './schemas.js';
import { renderTokenPage, TOKEN_FORM_SCRIPT } from './tokenPage.js';
import * as authService from './auth.service.js';
import * as twoFactorService from './twoFactor.service.js';

// Autenticación y acceso (ACC-01 a ACC-04). Las rutas sensibles llevan
// límite por IP (convención de seguridad). Los mensajes de ingreso y
// recuperación son genéricos: no revelan si la cuenta existe.

export const authRouter = Router();

const limiter = rateLimit({ keyPrefix: 'auth' });
// Activar, confirmar y desactivar el factor: solo cuentan los intentos fallidos, para que
// una sesión prestada no pruebe códigos sin fin y el uso normal no gaste cupo.
const twoFactorLimiter = rateLimit({ keyPrefix: '2fa-manage', countFailuresOnly: true });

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
      // Se ignora el resultado: un `sent` en la respuesta diría si la cuenta existe y está sin verificar.
      await authService.resendCode(req.validated.body);
      res.json({ message: 'Si la cuenta existe y no está verificada, enviamos un código nuevo' });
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

// Páginas simples para los enlaces de correo (C19 recuperación, C07
// activación): un formulario que envía JSON al POST de la misma ruta con el
// script de /token-form.js. La página no valida el token; lo hace el POST.
authRouter.get('/password/reset', (req, res) => {
  res.type('html').send(
    renderTokenPage({
      heading: 'Nueva contraseña',
      action: '/api/v1/auth/password/reset',
      token: req.query.token,
    }),
  );
});

authRouter.get('/activate', (req, res) => {
  res.type('html').send(
    renderTokenPage({
      heading: 'Activa tu cuenta',
      action: '/api/v1/auth/activate',
      token: req.query.token,
    }),
  );
});

authRouter.get('/token-form.js', (_req, res) => {
  res.type('js').send(TOKEN_FORM_SCRIPT);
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
authRouter.post(
  '/2fa/enable',
  requireAuth,
  requireUserAccount,
  twoFactorLimiter,
  validate({ body: schemas.twoFactorEnable }),
  async (req, res, next) => {
    try {
      const result = await twoFactorService.enableTwoFactor(req.auth.user, {
        ...req.validated.body,
        verifyGoogleIdToken,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

authRouter.post(
  '/2fa/confirm',
  requireAuth,
  requireUserAccount,
  twoFactorLimiter,
  validate({ body: schemas.twoFactorConfirm }),
  async (req, res, next) => {
    try {
      const result = await twoFactorService.confirmTwoFactor(req.auth.user, req.validated.body);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

authRouter.post(
  '/2fa/disable',
  requireAuth,
  requireUserAccount,
  twoFactorLimiter,
  validate({ body: schemas.twoFactorConfirm }),
  async (req, res, next) => {
    try {
      const result = await twoFactorService.disableTwoFactor(req.auth.user, req.validated.body);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);
