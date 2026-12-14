// Esquema OpenAPI base de la API. Se mantiene como objeto estático (sin
// swagger-jsdoc) y cada fase agrega los paths de su módulo.
// Confirma las acciones con efectos en cascada (409 y luego force=true, C66, C71).
const forceParameter = {
  name: 'force',
  in: 'query',
  description:
    'Solo el texto `true` confirma la cancelación en cascada; cualquier otro valor (`false`, `1`) se trata como ausente.',
  schema: { type: 'boolean', default: false },
};

export const openapiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'VoyBus API',
    version: '0.1.0',
    description:
      'API REST de VoyBus. Convenciones: errores como `{ error: { code, message, details } }`, ' +
      'listas como `{ items, total, page, pageSize }`, conflictos con 409 y `force=true`, ' +
      'fechas en UTC con ISO 8601. Un id de la URL que no sea un entero positivo responde 400. ' +
      'La interfaz es solo en español (C28).',
  },
  servers: [{ url: '/api/v1' }],
  tags: [
    { name: 'Salud', description: 'Estado del servicio' },
    { name: 'ACC', description: 'Acceso y cuentas (Fase 2)' },
    { name: 'RED', description: 'Red de transporte (Fase 3)' },
    { name: 'GPS', description: 'Tiempo real y GPS del conductor (Fase 4)' },
    { name: 'VIA', description: 'Vínculo y solicitud de parada (Fase 5)' },
    { name: 'VEH', description: 'Conductor, turnos y vehículos (Fase 6)' },
    { name: 'ADM', description: 'Administración (Fase 7)' },
    { name: 'NTF', description: 'Notificaciones y avisos (Fase 8)' },
  ],
  paths: {
    '/health': {
      get: {
        tags: ['Salud'],
        summary: 'Estado del servicio',
        operationId: 'getHealth',
        responses: {
          200: {
            description: 'Servicio operativo',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/HealthResponse' },
              },
            },
          },
        },
      },
    },
    '/auth/register': {
      post: {
        tags: ['ACC'],
        summary: 'Registro con correo (ACC-01)',
        description:
          'Si el correo pertenece a una cuenta de pasajero sin verificar, el registro nuevo la ' +
          'reemplaza (nombre y contraseña) y anula los códigos anteriores; así quien reservó el ' +
          'correo no deja fuera a su dueño. Las cuentas que no se verifican en 48 h se purgan. ' +
          'Dentro de los 60 s siguientes a otro registro del mismo correo responde 429 RESEND_TOO_SOON.',
        operationId: 'registerEmail',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name', 'email', 'password', 'confirmPassword', 'termsAccepted'],
                properties: {
                  name: { type: 'string', example: 'María Pérez' },
                  email: { type: 'string', format: 'email' },
                  password: {
                    type: 'string',
                    description: 'C09: 8–15 con mayúscula, minúscula, número y símbolo',
                  },
                  confirmPassword: { type: 'string' },
                  termsAccepted: { type: 'boolean', enum: [true] },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Cuenta creada; se envió el código de verificación' },
          400: { $ref: '#/components/responses/BadRequest' },
          409: { $ref: '#/components/responses/Conflict' },
          429: { $ref: '#/components/responses/RateLimited' },
        },
      },
    },
    '/auth/register/phone': {
      post: {
        tags: ['ACC'],
        summary: 'Registro con teléfono (ACC-01, C10)',
        operationId: 'registerPhone',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name', 'phone', 'password', 'confirmPassword', 'termsAccepted'],
                properties: {
                  name: { type: 'string' },
                  phone: { type: 'string', example: '+56912345678' },
                  password: { type: 'string' },
                  confirmPassword: { type: 'string' },
                  termsAccepted: { type: 'boolean', enum: [true] },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Cuenta creada; se envió el código SMS' },
          400: { $ref: '#/components/responses/BadRequest' },
          409: { $ref: '#/components/responses/Conflict' },
          429: { $ref: '#/components/responses/RateLimited' },
          503: { description: 'Producción sin proveedor de SMS (SMS_NOT_CONFIGURED)' },
        },
      },
    },
    '/auth/google': {
      post: {
        tags: ['ACC'],
        summary: 'Inicio/registro con Google (C11)',
        description:
          'Exige que Google declare verificado el correo del token (email_verified). Una cuenta ya ' +
          'registrada solo entra con la misma cuenta de Google (el sub guardado al crearla): otra ' +
          'cuenta de Google con el mismo correo recibe 401. Una cuenta deshabilitada recibe 403. ' +
          'Si la cuenta tiene la verificación en dos pasos activada no se crea sesión: responde ' +
          '{ twoFactorRequired: true, pendingToken } y el ingreso termina en POST /auth/2fa.',
        operationId: 'loginGoogle',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['idToken'],
                properties: { idToken: { type: 'string' } },
              },
            },
          },
        },
        responses: {
          200: {
            description:
              'Sesión creada para cuenta existente, o { twoFactorRequired, pendingToken } si tiene 2FA',
          },
          201: { description: 'Cuenta de Google creada y sesión iniciada' },
          401: {
            description:
              'Token de Google inválido, con el correo sin verificar o de otra cuenta de Google',
          },
          403: { description: 'Cuenta deshabilitada (ACCOUNT_DISABLED)' },
          409: { description: 'El correo ya existe con otro método (details.method indica cuál)' },
          503: { description: 'Sin GOOGLE_CLIENT_ID (GOOGLE_NOT_CONFIGURED)' },
        },
      },
    },
    '/auth/verify': {
      post: {
        tags: ['ACC'],
        summary: 'Verificar correo o teléfono con el código (C12)',
        operationId: 'verifyAccount',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['code'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  phone: { type: 'string' },
                  code: { type: 'string', pattern: '^\\d{6}$' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Cuenta verificada' },
          401: { $ref: '#/components/responses/Unauthorized' },
          429: { $ref: '#/components/responses/RateLimited' },
        },
      },
    },
    '/auth/resend-code': {
      post: {
        tags: ['ACC'],
        summary: 'Reenviar el código de verificación (máximo uno por 60 s, C10)',
        operationId: 'resendCode',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: { email: { type: 'string' }, phone: { type: 'string' } },
              },
            },
          },
        },
        responses: {
          200: {
            description:
              'Mensaje genérico, idéntico exista o no la cuenta y esté o no verificada (sin campo sent)',
          },
          429: { description: 'Demasiado pronto para reenviar (RESEND_TOO_SOON)' },
          503: { description: 'Reenvío por SMS en producción, sin proveedor (SMS_NOT_CONFIGURED)' },
        },
      },
    },
    '/auth/login': {
      post: {
        tags: ['ACC'],
        summary: 'Iniciar sesión (ACC-02; errores genéricos, bloqueo a los 5 intentos)',
        operationId: 'login',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['identifier', 'password'],
                properties: {
                  identifier: { type: 'string', description: 'Correo o teléfono en E.164' },
                  password: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Sesión creada, o verificación en dos pasos requerida',
            content: {
              'application/json': {
                schema: {
                  oneOf: [
                    {
                      type: 'object',
                      properties: {
                        token: { type: 'string' },
                        expiresAt: { type: 'string', format: 'date-time' },
                        user: { $ref: '#/components/schemas/UserProfile' },
                      },
                    },
                    {
                      type: 'object',
                      properties: {
                        twoFactorRequired: { type: 'boolean', example: true },
                        pendingToken: { type: 'string' },
                      },
                    },
                  ],
                },
              },
            },
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: {
            description:
              'Cuenta sin verificar o deshabilitada (ACCOUNT_DISABLED). Solo se dice con la contraseña correcta: con una incorrecta la respuesta es el 401 genérico',
          },
          429: { description: 'Cuenta bloqueada temporalmente (ACCOUNT_LOCKED)' },
        },
      },
    },
    '/auth/2fa': {
      post: {
        tags: ['ACC'],
        summary: 'Completar el ingreso con el código TOTP (C13)',
        description:
          'Cada código incorrecto cuenta para el mismo bloqueo que la contraseña: 5 intentos seguidos bloquean la cuenta 15 minutos (C14). Entrar de nuevo con la contraseña no reinicia el contador.',
        operationId: 'loginTwoFactor',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['pendingToken', 'code'],
                properties: { pendingToken: { type: 'string' }, code: { type: 'string' } },
              },
            },
          },
        },
        responses: {
          200: { description: 'Sesión creada' },
          401: { $ref: '#/components/responses/Unauthorized' },
          429: { description: 'Cuenta bloqueada temporalmente (ACCOUNT_LOCKED)' },
        },
      },
    },
    '/auth/logout': {
      post: {
        tags: ['ACC'],
        summary: 'Cerrar sesión y revocarla en el servidor (ACC-03, C16)',
        operationId: 'logout',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Sesión revocada' },
          401: { $ref: '#/components/responses/Unauthorized' },
        },
      },
    },
    '/auth/password/forgot': {
      post: {
        tags: ['ACC'],
        summary: 'Pedir enlace de recuperación (respuesta genérica, C19)',
        description:
          'Dentro de los 60 s siguientes a otra solicitud de la misma cuenta no se envía otro ' +
          'correo ni se invalida el enlace anterior; la respuesta es la misma. Un enlace pendiente ' +
          'deja de valer al cambiar la contraseña o el correo, al restablecer el 2FA o al ' +
          'deshabilitar la cuenta.',
        operationId: 'forgotPassword',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email'],
                properties: { email: { type: 'string' } },
              },
            },
          },
        },
        responses: { 200: { description: 'Mensaje genérico' } },
      },
    },
    '/auth/password/reset': {
      get: {
        tags: ['ACC'],
        summary: 'Página del enlace de recuperación (C19)',
        description:
          'Página HTML simple a la que lleva el enlace del correo: un formulario que envía el token y la contraseña nueva por POST a esta misma ruta. Su JavaScript sale de /auth/token-form.js, porque la CSP solo admite scripts del mismo origen. No valida el token: lo hace el POST.',
        operationId: 'resetPasswordPage',
        parameters: [{ name: 'token', in: 'query', schema: { type: 'string' } }],
        responses: {
          200: {
            description: 'Página HTML',
            content: { 'text/html': { schema: { type: 'string' } } },
          },
        },
      },
      post: {
        tags: ['ACC'],
        summary: 'Fijar la contraseña nueva con el enlace (un solo uso, C19)',
        operationId: 'resetPassword',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['token', 'password', 'confirmPassword'],
                properties: {
                  token: { type: 'string' },
                  password: { type: 'string' },
                  confirmPassword: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Contraseña actualizada y sesiones revocadas' },
          401: { description: 'Enlace inválido o vencido' },
        },
      },
    },
    '/auth/password/change': {
      post: {
        tags: ['ACC'],
        summary: 'Cambiar contraseña con sesión activa (ACC-04, C18)',
        description:
          'Exige la contraseña actual; los errores cuentan en el mismo bloqueo del ingreso ' +
          '(5 intentos, 15 min, C18). Al cambiarla se revocan todas las sesiones activas (C16).',
        operationId: 'changePassword',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['currentPassword', 'password', 'confirmPassword'],
                properties: {
                  currentPassword: { type: 'string', minLength: 1 },
                  password: {
                    type: 'string',
                    minLength: 8,
                    maxLength: 15,
                    description:
                      'C09: 8–15 con mayúscula, minúscula, número y símbolo; distinta de la actual',
                  },
                  confirmPassword: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Contraseña actualizada y sesiones revocadas',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['changed'],
                  properties: { changed: { type: 'boolean', example: true } },
                },
              },
            },
          },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          429: { description: 'Cuenta bloqueada temporalmente (ACCOUNT_LOCKED)' },
        },
      },
    },
    '/auth/recovery/phone': {
      post: {
        tags: ['ACC'],
        summary: 'Pedir código SMS de recuperación (C20)',
        operationId: 'requestPhoneRecovery',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['phone'],
                properties: { phone: { type: 'string' } },
              },
            },
          },
        },
        responses: {
          200: { description: 'Mensaje genérico' },
          503: { description: 'Producción sin proveedor de SMS (SMS_NOT_CONFIGURED)' },
        },
      },
    },
    '/auth/recovery/phone/confirm': {
      post: {
        tags: ['ACC'],
        summary: 'Confirmar el código SMS y fijar contraseña nueva (C20)',
        operationId: 'confirmPhoneRecovery',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['phone', 'code', 'password', 'confirmPassword'],
                properties: {
                  phone: { type: 'string' },
                  code: { type: 'string' },
                  password: { type: 'string' },
                  confirmPassword: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Contraseña actualizada' },
          401: { description: 'Código inválido' },
        },
      },
    },
    '/auth/activate': {
      get: {
        tags: ['ACC'],
        summary: 'Página del enlace de activación del conductor (C07)',
        description:
          'Página HTML simple a la que lleva el correo de activación: un formulario que envía el token y la contraseña nueva por POST a esta misma ruta. Usa el mismo script que la página de recuperación y no valida el token: lo hace el POST.',
        operationId: 'activateDriverPage',
        parameters: [{ name: 'token', in: 'query', schema: { type: 'string' } }],
        responses: {
          200: {
            description: 'Página HTML',
            content: { 'text/html': { schema: { type: 'string' } } },
          },
        },
      },
      post: {
        tags: ['ACC'],
        summary: 'Activar la cuenta de conductor con su enlace (72 h, C07)',
        operationId: 'activateDriver',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['token', 'password', 'confirmPassword'],
                properties: {
                  token: { type: 'string' },
                  password: { type: 'string' },
                  confirmPassword: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Cuenta activada' },
          401: { description: 'Enlace inválido o vencido' },
        },
      },
    },
    '/auth/2fa/enable': {
      post: {
        tags: ['ACC'],
        summary: 'Generar el secreto TOTP para escanear (C13)',
        description:
          'Exige autenticarse de nuevo: la contraseña actual o, en una cuenta de Google (sin ' +
          'contraseña), un idToken de Google reciente de la misma cuenta. Las contraseñas erróneas ' +
          'cuentan en el bloqueo del ingreso. Solo cuentas: un invitado recibe 403.',
        operationId: 'enableTwoFactor',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                description: 'Envía password, o idToken si la cuenta es de Google',
                properties: {
                  password: { type: 'string' },
                  idToken: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Secreto y otpauth URI para la app autenticadora',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { secret: { type: 'string' }, keyUri: { type: 'string' } },
                },
              },
            },
          },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Sesión de invitado' },
          429: { description: 'Cuenta bloqueada (ACCOUNT_LOCKED) o límite por IP' },
        },
      },
    },
    '/auth/2fa/confirm': {
      post: {
        tags: ['ACC'],
        summary: 'Confirmar el código y activar 2FA (C13)',
        operationId: 'confirmTwoFactor',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['code'],
                properties: { code: { type: 'string' } },
              },
            },
          },
        },
        responses: {
          200: { description: '2FA activada' },
          401: { $ref: '#/components/responses/Unauthorized' },
        },
      },
    },
    '/auth/2fa/disable': {
      post: {
        tags: ['ACC'],
        summary: 'Desactivar 2FA con un código válido (C13)',
        operationId: 'disableTwoFactor',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['code'],
                properties: { code: { type: 'string' } },
              },
            },
          },
        },
        responses: {
          200: { description: '2FA desactivada' },
          401: { $ref: '#/components/responses/Unauthorized' },
        },
      },
    },
    '/me': {
      get: {
        tags: ['ACC'],
        summary: 'Perfil propio (ACC-05)',
        operationId: 'getMe',
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: 'Perfil del usuario autenticado',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/UserProfile' } },
            },
          },
          401: { $ref: '#/components/responses/Unauthorized' },
        },
      },
      patch: {
        tags: ['ACC'],
        summary: 'Actualizar nombre y alias (C23; el alias es único sin distinguir mayúsculas)',
        operationId: 'updateMe',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  name: {
                    type: 'string',
                    description: '2–50 letras con tildes, espacios, apóstrofo y guion',
                  },
                  alias: {
                    type: ['string', 'null'],
                    description: '1–15 letras o números; null lo quita',
                  },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Perfil actualizado' },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          409: { description: 'El alias ya está en uso' },
        },
      },
      delete: {
        tags: ['ACC'],
        summary: 'Eliminar la cuenta propia (solo pasajero)',
        description:
          'Borra la cuenta y todo lo que cuelga de ella: vinculaciones y sus solicitudes de parada ' +
          '(también una vinculación activa), avisos, favoritos, preferencias, tokens de push, ' +
          'códigos y sesiones; después, la foto de perfil. Qué pide el cuerpo depende de la cuenta: ' +
          'EMAIL y PHONE, `password`; GOOGLE, `idToken` reciente de la misma cuenta; con 2FA ' +
          'activo, además `code` (TOTP de 6 dígitos). La contraseña y el código cuentan en el mismo ' +
          'bloqueo del ingreso: 5 fallos bloquean la cuenta 15 min (429 ACCOUNT_LOCKED). Las ' +
          'solicitudes fallidas tienen además un tope por IP (429 RATE_LIMITED).',
        operationId: 'deleteMe',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  password: { type: 'string', description: 'Cuentas EMAIL y PHONE' },
                  idToken: {
                    type: 'string',
                    description: 'Cuentas GOOGLE: ID token reciente de la misma cuenta',
                  },
                  code: {
                    type: 'string',
                    pattern: '^\\d{6}$',
                    description: 'Código del autenticador, solo con 2FA activo',
                  },
                },
              },
              examples: {
                email: {
                  summary: 'Cuenta de correo o teléfono',
                  value: { password: 'Clave#Segura9' },
                },
                google: { summary: 'Cuenta de Google', value: { idToken: 'eyJhbGciOi...' } },
                twoFactor: {
                  summary: 'Cuenta con 2FA',
                  value: { password: 'Clave#Segura9', code: '123456' },
                },
              },
            },
          },
        },
        responses: {
          204: { description: 'Cuenta eliminada; el token deja de servir' },
          400: {
            description:
              'Falta el campo que exige la cuenta (`password`, `idToken` o `code`) o su formato no es válido',
          },
          401: {
            description:
              'Sin sesión; la contraseña o el código del autenticador no son correctos; o el ID token de Google no es válido o es de otra cuenta',
          },
          403: {
            description:
              'Cuenta de conductor o administrador (las gestiona un administrador) o sesión de invitado',
          },
          429: {
            description:
              'Cuenta bloqueada por intentos fallidos (ACCOUNT_LOCKED) o tope por IP (RATE_LIMITED)',
          },
        },
      },
    },
    '/me/photo': {
      post: {
        tags: ['ACC'],
        summary: 'Subir foto de perfil (JPG/PNG ≤ 2 MB; se reescala a 512×512, C22)',
        operationId: 'uploadPhoto',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['photo'],
                properties: { photo: { type: 'string', format: 'binary' } },
              },
            },
          },
        },
        responses: {
          200: {
            description:
              'Perfil con photoUrl nueva: una ruta con la carpeta del usuario y un nombre aleatorio que cambia con cada foto. La anterior deja de existir',
          },
          400: { $ref: '#/components/responses/BadRequest' },
        },
      },
      delete: {
        tags: ['ACC'],
        summary: 'Quitar la foto (vuelve a la predeterminada, C22)',
        operationId: 'removePhoto',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Foto eliminada; su URL deja de servir' } },
      },
    },
    '/uploads/{folder}/{ownerId}/{file}': {
      // Fuera de /api/v1: la URL completa es la que devuelven photoUrl.
      servers: [{ url: '/' }],
      get: {
        tags: ['ACC'],
        summary: 'Descargar una foto subida: de perfil (C22) o de incidencia (C61)',
        description:
          'Exige sesión (la cabecera Authorization de siempre). La ven su dueño y los administradores; ' +
          'para cualquier otro, invitados incluidos, responde 404 como si no existiera. La ruta ' +
          'se toma tal cual de photoUrl. La respuesta lleva Cache-Control: private, no-cache.',
        operationId: 'getUploadedPhoto',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'folder',
            in: 'path',
            required: true,
            schema: { type: 'string', enum: ['profiles', 'incidents'] },
          },
          {
            name: 'ownerId',
            in: 'path',
            required: true,
            description: 'Id del usuario dueño (perfil) o del conductor que reportó (incidencia)',
            schema: { type: 'integer' },
          },
          {
            name: 'file',
            in: 'path',
            required: true,
            schema: { type: 'string', pattern: '^[0-9a-f]{32}\\.jpg$' },
          },
        ],
        responses: {
          200: {
            description: 'La imagen en JPEG',
            content: { 'image/jpeg': { schema: { type: 'string', format: 'binary' } } },
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          404: { description: 'La foto no existe o no es tuya' },
        },
      },
    },
    '/me/email': {
      put: {
        tags: ['ACC'],
        summary: 'Solicitar cambio de correo: se verifica el nuevo antes de reemplazar (C24)',
        description:
          'La contraseña cuenta en el mismo bloqueo del ingreso. Una solicitud cada 60 s por cuenta ' +
          '(429 RESEND_TOO_SOON, también con solicitudes simultáneas) y a lo más 3 códigos al día ' +
          'a una misma dirección (429 RATE_LIMITED).',
        operationId: 'requestEmailChange',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['newEmail', 'password'],
                properties: { newEmail: { type: 'string' }, password: { type: 'string' } },
              },
            },
          },
        },
        responses: {
          200: { description: 'Código enviado al correo nuevo' },
          401: { $ref: '#/components/responses/Unauthorized' },
          429: { description: 'Cuenta bloqueada, espera de 60 s o tope diario por dirección' },
        },
      },
    },
    '/me/email/verify': {
      post: {
        tags: ['ACC'],
        summary: 'Confirmar el cambio de correo con el código (C24)',
        description: 'El código se agota a los 5 intentos fallidos, como el de verificación.',
        operationId: 'confirmEmailChange',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['code'],
                properties: { code: { type: 'string' } },
              },
            },
          },
        },
        responses: {
          200: { description: 'Correo actualizado' },
          401: { $ref: '#/components/responses/Unauthorized' },
          429: { $ref: '#/components/responses/RateLimited' },
        },
      },
    },
    '/me/preferences': {
      get: {
        tags: ['ACC'],
        summary: 'Preferencias propias (ACC-06)',
        operationId: 'getPreferences',
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description:
              'Idioma, tema y avisos por tipo, más `configurableTypes` (los que el rol puede activar o desactivar) y `lockedTypes` (los que el rol recibe y no puede desactivar, C29)',
          },
        },
      },
      put: {
        tags: ['ACC'],
        summary: 'Actualizar tema y avisos por tipo (C27, C29)',
        operationId: 'updatePreferences',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['theme'],
                properties: {
                  theme: { type: 'string', enum: ['LIGHT', 'DARK', 'AUTO'] },
                  notificationsByType: {
                    type: 'object',
                    additionalProperties: { type: 'boolean' },
                  },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Preferencias actualizadas' },
          400: {
            description:
              'Aviso bloqueado (STOP_NEXT, GPS_LOST, LOCATION_STALE, VEHICLE_STATUS_CHANGED, VEHICLE_OUT_OF_SERVICE) o tipo de otro rol (C29)',
          },
        },
      },
    },
    '/me/favorites': {
      get: {
        tags: ['ACC'],
        summary: 'Líneas y paraderos favoritos (ACC-05, C25)',
        operationId: 'listFavorites',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: '{ lines, stops }' } },
      },
    },
    '/me/favorites/lines/{lineId}': {
      put: {
        tags: ['ACC'],
        summary: 'Agregar línea a favoritos',
        operationId: 'addFavoriteLine',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'lineId', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          201: { description: 'Agregada (idempotente)' },
          404: { $ref: '#/components/responses/NotFound' },
        },
      },
      delete: {
        tags: ['ACC'],
        summary: 'Quitar línea de favoritos',
        operationId: 'removeFavoriteLine',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'lineId', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'Quitada (idempotente)' } },
      },
    },
    '/me/favorites/stops/{stopId}': {
      put: {
        tags: ['ACC'],
        summary: 'Agregar paradero a favoritos',
        operationId: 'addFavoriteStop',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'stopId', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          201: { description: 'Agregado (idempotente)' },
          404: { $ref: '#/components/responses/NotFound' },
        },
      },
      delete: {
        tags: ['ACC'],
        summary: 'Quitar paradero de favoritos',
        operationId: 'removeFavoriteStop',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'stopId', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'Quitado (idempotente)' } },
      },
    },
    '/me/history': {
      get: {
        tags: ['ACC'],
        summary: 'Historial de viajes vinculados con sus solicitudes (ACC-07, C31, C32)',
        description: 'Cada entrada trae sus solicitudes de la más antigua a la más reciente.',
        operationId: 'getHistory',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'pageSize', in: 'query', schema: { type: 'integer', default: 20 } },
          {
            name: 'from',
            in: 'query',
            schema: { type: 'string', example: '2026-10-16' },
            description: 'Día en calendario de Santiago (inclusive)',
          },
          {
            name: 'to',
            in: 'query',
            schema: { type: 'string', example: '2026-10-16' },
            description: 'Día en calendario de Santiago (inclusive); un día = from = to',
          },
          { name: 'lineId', in: 'query', schema: { type: 'integer' } },
        ],
        responses: {
          200: {
            description:
              'Lista paginada; cada registro trae sus solicitudes (vacío = sin solicitud de parada)',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/PagedList' } },
            },
          },
          401: { $ref: '#/components/responses/Unauthorized' },
        },
      },
    },
    '/guest/sessions': {
      post: {
        tags: ['ACC'],
        summary: 'Crear sesión de invitado (C06: vence a las 24 h sin actividad)',
        operationId: 'createGuestSession',
        responses: {
          201: {
            description: 'JWT de rol GUEST',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    guestSessionId: { type: 'string', format: 'uuid' },
                    token: { type: 'string' },
                    expiresAt: { type: 'string', format: 'date-time' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/lines': {
      get: {
        tags: ['RED'],
        summary: 'Listar líneas visibles (RED-01, C34)',
        description:
          'Sin sesión, con límite por IP (600 por 15 min). Incluye inicio y término del recorrido de ida, y si la línea está «en horario» según la hora de Chile. Las desactivadas no aparecen; las suspendidas vienen con su motivo. Cada línea lista sus recorridos (id, sentido, activo y estado del trazado). No trae la geometría de los recorridos: está en el detalle de la línea.',
        operationId: 'listLines',
        responses: {
          200: {
            description: 'Arreglo de líneas ordenadas por código',
            content: {
              'application/json': {
                schema: { type: 'array', items: { $ref: '#/components/schemas/LineSummary' } },
              },
            },
          },
          429: { $ref: '#/components/responses/RateLimited' },
        },
      },
    },
    '/lines/{id}': {
      get: {
        tags: ['RED'],
        summary: 'Detalle de una línea con recorridos, horarios y paraderos ordenados (RED-01)',
        operationId: 'getLine',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: {
            description: 'Detalle de la línea',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/LineDetail' } },
            },
          },
          404: { $ref: '#/components/responses/NotFound' },
        },
      },
    },
    '/stops': {
      get: {
        tags: ['RED'],
        summary: 'Listar paraderos activos, con filtros (RED-02, C39, C40)',
        description:
          'Sin sesión. Filtra por área visible (bbox) o cercanía a un punto (near + radiusM). La ubicación del pasajero es opcional y no se guarda. Los desactivados se ocultan.',
        operationId: 'listStops',
        parameters: [
          {
            name: 'bbox',
            in: 'query',
            schema: { type: 'string' },
            description: 'minLon,minLat,maxLon,maxLat',
          },
          { name: 'near', in: 'query', schema: { type: 'string' }, description: 'lat,lon' },
          { name: 'radiusM', in: 'query', schema: { type: 'integer', default: 500 } },
          {
            name: 'q',
            in: 'query',
            schema: { type: 'string' },
            description:
              'Coincidencia parcial por código o nombre, sin distinguir mayúsculas ni tildes (C38)',
          },
        ],
        responses: {
          200: {
            description: 'Arreglo de paraderos (con distanceM si se filtró por cercanía)',
            content: {
              'application/json': {
                schema: { type: 'array', items: { $ref: '#/components/schemas/Stop' } },
              },
            },
          },
          400: { $ref: '#/components/responses/BadRequest' },
        },
      },
    },
    '/stops/{id}': {
      get: {
        tags: ['RED'],
        summary: 'Detalle de un paradero con las líneas que pasan y sus sentidos (RED-02)',
        operationId: 'getStop',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: {
            description: 'Detalle del paradero',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/StopDetail' } },
            },
          },
          404: { $ref: '#/components/responses/NotFound' },
        },
      },
    },
    '/search': {
      get: {
        tags: ['RED'],
        summary: 'Buscar líneas y paraderos por código o nombre (C38)',
        description:
          'Sin sesión. Coincidencia parcial sin distinguir mayúsculas ni tildes sobre la columna normalizada search_text.',
        operationId: 'search',
        parameters: [
          { name: 'q', in: 'query', required: true, schema: { type: 'string', minLength: 2 } },
        ],
        responses: {
          200: {
            description: '{ lines, stops }',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/SearchResult' } },
            },
          },
          400: { $ref: '#/components/responses/BadRequest' },
          429: { $ref: '#/components/responses/RateLimited' },
        },
      },
    },
    '/admin/lines/{id}/suspend': {
      post: {
        tags: ['RED'],
        summary: 'Suspender una línea con motivo y fecha estimada opcional (C37)',
        operationId: 'suspendLine',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['reason'],
                properties: {
                  reason: { type: 'string', minLength: 3 },
                  expectedResumeAt: { type: 'string', format: 'date-time' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Línea suspendida' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { $ref: '#/components/responses/NotFound' },
          409: { $ref: '#/components/responses/Conflict' },
        },
      },
    },
    '/admin/lines/{id}/reactivate': {
      post: {
        tags: ['RED'],
        summary: 'Reactivar una línea suspendida (C37) o desactivada (ADM-01)',
        operationId: 'reactivateLine',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Línea activa de nuevo' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { $ref: '#/components/responses/NotFound' },
          409: { $ref: '#/components/responses/Conflict' },
        },
      },
    },
    '/admin/routes/{id}/recalculate': {
      post: {
        tags: ['RED'],
        summary: 'Recalcular el trazado de un recorrido con OpenRouteService (C35)',
        description:
          'Guarda geometría, distancia y duración estimada. Si falla, el recorrido queda FAILED y no se usa en nuevas asignaciones hasta recalcularlo. Requiere ORS_API_KEY.',
        operationId: 'recalculateRoute',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Trazado calculado (geometryStatus READY)' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { $ref: '#/components/responses/NotFound' },
          409: { description: 'El recorrido necesita al menos 2 paraderos' },
          502: { description: 'El proveedor de rutas falló (geometryStatus FAILED)' },
          503: { description: 'ORS no configurado (ORS_NOT_CONFIGURED)' },
        },
      },
    },
    '/driver/trips/{id}/locations': {
      post: {
        tags: ['GPS'],
        summary: 'Enviar un lote de posiciones del GPS del conductor (C79, C54)',
        description:
          'Solo con un viaje en curso asignado al conductor. Descarta lecturas con precisión peor que 50 m (C03) y las fechadas más de 60 s por delante de la hora del servidor (discardedFuture: una hora futura congelaría la posición y taparía el aviso de pérdida de GPS, C85), guarda la última posición, marca los paraderos superados o sin registro (C03, C51) y publica vehicle:position por Socket.IO. Un lote con lecturas descartadas responde 200 igual. Requiere rol DRIVER.',
        operationId: 'submitTripLocations',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/LocationBatch' } },
          },
        },
        responses: {
          200: {
            description:
              'Resumen del lote: aceptadas, descartadas, paraderos detectados y última posición',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/LocationBatchResult' } },
            },
          },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol DRIVER' },
          404: { description: 'Viaje inexistente o de otro conductor (TRIP_NOT_FOUND)' },
          409: { description: 'El viaje no está en curso (TRIP_NOT_IN_PROGRESS)' },
        },
      },
    },
    '/lines/{id}/live': {
      get: {
        tags: ['GPS'],
        summary: 'Vehículos en servicio de una línea ahora (RED-03*)',
        description:
          'Estado actual al reconectar (doc 2.2): los mapas no hacen polling (C05); las actualizaciones llegan por Socket.IO en las salas line:{lineId}, trip:{tripId} y admin mediante vehicle:position y trip:ended ({ tripId, lineId, status, endReason, endedAt }), este último cuando un viaje en curso termina, se cierra automáticamente o se cancela. Entre 30 s y 10 min sin datos el vehículo se muestra «en gris» (stale) con la hora de su última señal; a los 10 min se oculta al público (C43, HIDE_VEHICLE_AFTER_SECONDS). Acepta sesión de invitado.',
        operationId: 'getLineLive',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: {
            description: 'Vehículos en servicio de la línea',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/LineLive' } },
            },
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          404: { description: 'Línea inexistente (LINE_NOT_FOUND)' },
        },
      },
    },
    '/admin/live': {
      get: {
        tags: ['GPS'],
        summary: 'Monitoreo global de la operación en curso (ADM-04)',
        operationId: 'getOperationLive',
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: 'Viajes en curso con posición reciente',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    items: { type: 'array', items: { $ref: '#/components/schemas/LiveVehicle' } },
                    total: { type: 'integer' },
                  },
                },
              },
            },
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
        },
      },
    },
    '/admin/live/trips/{id}': {
      get: {
        tags: ['ADM'],
        summary: 'Detalle de monitoreo de un vehículo en circulación (ADM-04)',
        description:
          'Conductor y turno, línea, recorrido y sentido, última ubicación con su hora (`at`, `stale`, `signalLost`), estado del vehículo, paraderos con solicitudes abiertas e incidencias del viaje o no resueltas del vehículo.',
        operationId: 'getTripMonitor',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Detalle del viaje en curso' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Viaje no encontrado' },
          409: { description: 'El viaje no está en curso (TRIP_NOT_IN_PROGRESS)' },
        },
      },
    },
    '/links': {
      post: {
        tags: ['VIA'],
        summary: 'Vincularse a un vehículo por QR o código (VIA-01, C45, C46)',
        description:
          'Solo exige que el código corresponda a un vehículo con un viaje en curso (C46): ' +
          'no se valida la ubicación del pasajero. Una vinculación activa por pasajero o ' +
          'invitado. Devuelve el resumen del viaje y los paraderos aún no superados (doc 2.2). ' +
          'Acepta cuenta de pasajero o sesión de invitado (C06). El código tiene 6 dígitos, así ' +
          'que cada IP admite 20 respuestas de error (404 o 409) por ventana de 15 min; los ' +
          'aciertos no cuentan y, agotado el cupo, responde 429 aun con un código correcto.',
        operationId: 'createLinkage',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateLinkage' } },
          },
        },
        responses: {
          201: {
            description: 'Vinculación creada con el estado del viaje',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/LinkageCreated' } },
            },
          },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          404: {
            description:
              'Código desconocido o de un vehículo sin viaje en curso (LINK_CODE_NOT_FOUND, misma respuesta en ambos casos)',
          },
          409: { description: 'Ya vinculado (ALREADY_LINKED)' },
          429: { $ref: '#/components/responses/RateLimited' },
        },
      },
    },
    '/links/preview': {
      get: {
        tags: ['VIA'],
        summary: 'Ver el bus de un código antes de vincularse (VIA-01)',
        description:
          'Devuelve el vehículo, la línea y el sentido del viaje en curso del código, para que el ' +
          'pasajero confirme el bus antes de vincularse. No crea nada. Sus respuestas de error ' +
          'gastan el mismo cupo que POST /links.',
        operationId: 'previewLinkage',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'linkCode', in: 'query', required: true, schema: { type: 'string' } }],
        responses: {
          200: {
            description: 'Resumen del viaje del código',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { trip: { $ref: '#/components/schemas/LinkedTrip' } },
                },
              },
            },
          },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          404: {
            description:
              'Código desconocido o de un vehículo sin viaje en curso (LINK_CODE_NOT_FOUND, misma respuesta en ambos casos)',
          },
          429: { $ref: '#/components/responses/RateLimited' },
        },
      },
    },
    '/links/{id}': {
      get: {
        tags: ['VIA'],
        summary: 'Estado de la vinculación al reconectar (VIA-03)',
        description:
          'Estado actual de la vinculación: resumen del viaje, paraderos aún no superados y ' +
          'solicitudes con su estado. Solo el dueño de la vinculación (usuario o invitado).',
        operationId: 'getLinkageState',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: {
            description: 'Estado de la vinculación',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/LinkageState' } },
            },
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          404: { description: 'Vinculación inexistente o ajena (LINKAGE_NOT_FOUND)' },
        },
      },
    },
    '/links/{id}/unlink': {
      post: {
        tags: ['VIA'],
        summary: 'Desvincularse del vehículo (VIA-01)',
        description:
          'Cierra la vinculación (endReason UNLINKED) y, en la misma transacción, las ' +
          'solicitudes abiertas con closeReason UNLINKED; cada cierre publica request:status ' +
          'a la sala del viaje.',
        operationId: 'unlink',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: {
            description: 'Vinculación cerrada',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/UnlinkResult' } },
            },
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          404: { description: 'Vinculación inexistente o ajena (LINKAGE_NOT_FOUND)' },
          409: { description: 'La vinculación ya está cerrada (LINKAGE_CLOSED)' },
        },
      },
    },
    '/links/{id}/stop-requests': {
      post: {
        tags: ['VIA'],
        summary: 'Solicitar parada en un paradero del recorrido (VIA-02, C48 a C52)',
        description:
          'Exige el header Idempotency-Key (C50): con la misma clave y destino devuelve la ' +
          'solicitud existente (200 duplicated), con otro destino responde 409 ' +
          '(IDEMPOTENCY_MISMATCH). Una solicitud abierta por vinculación; para cambiar de ' +
          'destino se cancela y se crea otra (C48). Nace PRÓXIMA si el destino ya es el ' +
          'siguiente paradero y el vehículo está a 150 m o más (C49, C52); si no, ENVIADA. ' +
          'Publica stop:requested a la sala del viaje y envía un push de prioridad alta al ' +
          'conductor (C57).',
        operationId: 'createStopRequest',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
          {
            name: 'Idempotency-Key',
            in: 'header',
            required: true,
            schema: { type: 'string', minLength: 8, maxLength: 128 },
            description: 'Clave de idempotencia del cliente (C50)',
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateStopRequest' } },
          },
        },
        responses: {
          201: {
            description: 'Solicitud creada',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/StopRequestResult' } },
            },
          },
          200: {
            description: 'Reintento con la misma clave y destino (duplicated: true)',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/StopRequestResult' } },
            },
          },
          400: { description: 'Falta o es inválida la Idempotency-Key (IDEMPOTENCY_KEY_REQUIRED)' },
          401: { $ref: '#/components/responses/Unauthorized' },
          404: {
            description:
              'Vinculación inexistente o ajena (LINKAGE_NOT_FOUND); paradero fuera del recorrido (STOP_NOT_IN_ROUTE)',
          },
          409: {
            description:
              'Vinculación cerrada (LINKAGE_CLOSED); solicitud abierta (OPEN_REQUEST_EXISTS); clave con otro destino (IDEMPOTENCY_MISMATCH); paradero ya superado (STOP_ALREADY_PASSED); viaje ya no en curso (TRIP_NOT_IN_PROGRESS); vehículo a menos de 150 m del siguiente paradero (TOO_CLOSE_TO_STOP, C49)',
          },
          429: {
            description:
              'Tope de 50 solicitudes por vinculación (STOP_REQUEST_LIMIT) o límite de 60 por sesión y ventana (RATE_LIMITED)',
          },
        },
      },
    },
    '/links/{id}/stop-requests/{requestId}/cancel': {
      post: {
        tags: ['VIA'],
        summary: 'Cancelar una solicitud mientras está ENVIADA (C48)',
        description:
          'Solo se puede cancelar en estado ENVIADA; si ya pasó a PRÓXIMA se rechaza con 409 ' +
          '(para cambiar de destino se cancela y se crea otra). Cierra con closeReason ' +
          'CANCELLED_BY_PASSENGER y publica request:status a la sala del viaje.',
        operationId: 'cancelStopRequest',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
          { name: 'requestId', in: 'path', required: true, schema: { type: 'integer' } },
        ],
        responses: {
          200: {
            description: 'Solicitud cancelada',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/StopRequest' } },
            },
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          404: {
            description:
              'Vinculación inexistente o ajena (LINKAGE_NOT_FOUND); solicitud inexistente (REQUEST_NOT_FOUND)',
          },
          409: {
            description:
              'Vinculación cerrada (LINKAGE_CLOSED); la solicitud ya no está ENVIADA (REQUEST_NOT_SENT)',
          },
        },
      },
    },
    '/driver/shifts': {
      get: {
        tags: ['VEH'],
        summary: 'Turnos asignados al conductor (VEH-01)',
        description: 'Lista paginada de turnos propios con sus viajes. Requiere rol DRIVER.',
        operationId: 'listDriverShifts',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'status',
            in: 'query',
            required: false,
            schema: {
              type: 'string',
              enum: ['SCHEDULED', 'IN_PROGRESS', 'FINISHED', 'CANCELLED', 'NOT_PERFORMED'],
            },
          },
          { name: 'page', in: 'query', schema: { type: 'integer' } },
          { name: 'pageSize', in: 'query', schema: { type: 'integer' } },
        ],
        responses: {
          200: {
            description: 'Turnos del conductor',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/PagedList' },
                    {
                      type: 'object',
                      properties: {
                        items: {
                          type: 'array',
                          items: { $ref: '#/components/schemas/ShiftDetail' },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol DRIVER' },
        },
      },
    },
    '/driver/shifts/{id}': {
      get: {
        tags: ['VEH'],
        summary: 'Detalle de un turno propio con sus viajes (VEH-01)',
        operationId: 'getDriverShift',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: {
            description: 'Turno con viajes y justificación',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/ShiftDetail' } },
            },
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol DRIVER' },
          404: { description: 'Turno inexistente o ajeno' },
        },
      },
    },
    '/driver/shifts/{id}/start': {
      post: {
        tags: ['VEH'],
        summary: 'Iniciar el turno registrando el estado del vehículo (VEH-03, C53, C58, C59)',
        description:
          'Desde 30 min antes de la hora prevista (C53). El conductor registra el vehículo ' +
          'como operativo o con observaciones (descripción de al menos 10 caracteres, C58); ' +
          'no puede iniciar con el vehículo fuera de servicio (C60) ni ponerlo en mantenimiento ' +
          '(C59). Con el vehículo en mantenimiento o fuera de servicio no puede dejarlo operativo ' +
          'al iniciar: solo el admin lo devuelve a operativo (C59). Guarda el atraso de inicio (C62).',
        operationId: 'startShift',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/StartShiftRequest' } },
          },
        },
        responses: {
          200: {
            description: 'Turno en curso',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/ShiftDetail' } },
            },
          },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol DRIVER' },
          404: { description: 'Turno inexistente o ajeno' },
          409: {
            description:
              'No está programado (SHIFT_NOT_SCHEDULED); antes de la ventana anticipada (TOO_EARLY); vehículo fuera de servicio, o en mantenimiento o fuera de servicio y el conductor intenta dejarlo operativo (VEHICLE_NOT_OPERATIONAL)',
          },
        },
      },
    },
    '/driver/shifts/{id}/finish': {
      post: {
        tags: ['VEH'],
        summary: 'Finalizar el turno (VEH-03, C62, C64)',
        description:
          'Sus viajes sin iniciar quedan CANCELLED con NOT_PERFORMED (C64) y se evalúa el ' +
          'término anticipado contra la tolerancia (C62). No se puede cerrar con un viaje en curso.',
        operationId: 'finishShift',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: {
            description: 'Turno finalizado con la cuenta de viajes cancelados',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/ShiftDetail' },
                    { type: 'object', properties: { cancelledTrips: { type: 'integer' } } },
                  ],
                },
              },
            },
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol DRIVER' },
          404: { description: 'Turno inexistente o ajeno' },
          409: {
            description:
              'El turno no está en curso (SHIFT_NOT_IN_PROGRESS); hay un viaje en curso (TRIP_IN_PROGRESS)',
          },
        },
      },
    },
    '/driver/shifts/{id}/vehicle-status': {
      post: {
        tags: ['VEH'],
        summary: 'Cambiar el estado del vehículo durante el turno (C58, C59, C60)',
        description:
          'El conductor solo puede marcar «operativo con observaciones» o «fuera de servicio», con descripción de al menos 10 caracteres (C58); volver a operativo es del admin (C59). Fuera de servicio con un viaje en curso lo finaliza con VEHICLE_OUT_OF_SERVICE, cierra vínculos y solicitudes (TRIP_FINISHED), publica trip:ended ({ tripId, lineId, status, endReason, endedAt }) por Socket.IO en las salas line:{lineId}, trip:{tripId} y admin, y avisa al admin; los viajes pendientes quedan bloqueados hasta que el admin reasigne o cancele (C60).',
        operationId: 'setVehicleStatus',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/VehicleStatusRequest' } },
          },
        },
        responses: {
          200: {
            description: 'Estado registrado; finishedTripId indica el viaje cerrado por C60',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/VehicleStatusResult' } },
            },
          },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol DRIVER' },
          404: { description: 'Turno inexistente o ajeno' },
          409: {
            description:
              'El turno no está en curso (SHIFT_NOT_IN_PROGRESS); o el vehículo está fuera de servicio o en mantenimiento y el conductor intenta dejarlo operativo (VEHICLE_NOT_OPERATIONAL, C59)',
          },
        },
      },
    },
    '/driver/shifts/{id}/justification': {
      put: {
        tags: ['VEH'],
        summary: 'Justificar el atraso del turno (C63)',
        description:
          'Opcional, una por turno, editable hasta 24 h después de su término (el real si ' +
          'ya cerró, o el previsto). El admin la lee; no hay aprobación.',
        operationId: 'setJustification',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/JustificationRequest' } },
          },
        },
        responses: {
          200: {
            description: 'Justificación guardada',
            content: {
              'application/json': {
                type: 'object',
                properties: {
                  id: { type: 'integer' },
                  justification: { type: 'string' },
                  updated: { type: 'boolean' },
                },
              },
            },
          },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol DRIVER' },
          404: { description: 'Turno inexistente o ajeno' },
          409: { description: 'Fuera de la ventana de 24 h (JUSTIFICATION_WINDOW_CLOSED)' },
        },
      },
    },
    '/driver/trips/{id}/start': {
      post: {
        tags: ['VEH'],
        summary: 'Iniciar un viaje del turno (VEH-01, C53, C65)',
        description:
          'Con el turno en curso, en el orden asignado, uno a la vez y desde 15 min antes de ' +
          'su hora (C53). Copia los paraderos y la geometría del recorrido (C65). Si el vehículo ' +
          'no está operativo el viaje queda bloqueado (C60).',
        operationId: 'startTrip',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: {
            description: 'Viaje en curso con sus paraderos',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/TripStarted' } },
            },
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol DRIVER' },
          404: { description: 'Viaje inexistente o ajeno' },
          409: {
            description:
              'Turno no iniciado (SHIFT_NOT_IN_PROGRESS); viaje no programado (TRIP_NOT_SCHEDULED); ya hay uno en curso (TRIP_ALREADY_IN_PROGRESS); fuera de orden (TRIP_OUT_OF_ORDER); antes de la ventana (TOO_EARLY); vehículo no operativo (VEHICLE_NOT_OPERATIONAL)',
          },
        },
      },
    },
    '/driver/trips/{id}/finish': {
      post: {
        tags: ['VEH'],
        summary: 'Finalizar el viaje (VEH-01, C55)',
        description:
          'Si el último paradero está superado queda TERMINAL_REACHED; si no, se exige motivo y queda EARLY_FINISH. Cierra las vinculaciones y solicitudes abiertas con TRIP_FINISHED y publica trip:ended ({ tripId, lineId, status, endReason, endedAt }) por Socket.IO en las salas line:{lineId}, trip:{tripId} y admin.',
        operationId: 'finishTrip',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          required: false,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/FinishTripRequest' } },
          },
        },
        responses: {
          200: {
            description: 'Viaje finalizado',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/TripBrief' } },
            },
          },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol DRIVER' },
          404: { description: 'Viaje inexistente o ajeno' },
          409: {
            description:
              'El viaje no está en curso (TRIP_NOT_IN_PROGRESS); sin motivo lejos del terminal (TRIP_TERMINAL_NOT_REACHED)',
          },
        },
      },
    },
    '/driver/incidents': {
      post: {
        tags: ['VEH'],
        summary: 'Reportar una incidencia (VEH-03, C61)',
        description:
          'Tipo, gravedad, comentario y foto opcional (JPG/PNG, máximo 5 MB, reescalada a ' +
          '1600 px). Requiere un turno en curso: el vehículo es el del turno y el viaje en curso ' +
          'queda asociado. Nace ABIERTA y el aviso va solo al admin (C61), que decide escalarla.',
        operationId: 'createIncident',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['type', 'severity', 'description'],
                properties: {
                  type: { type: 'string', enum: ['VEHICLE', 'ROUTE'] },
                  severity: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH'] },
                  description: { type: 'string' },
                  photo: {
                    type: 'string',
                    format: 'binary',
                    description: 'Foto opcional (JPG/PNG, máximo 5 MB)',
                  },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Incidencia registrada',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/IncidentReported' } },
            },
          },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol DRIVER' },
          409: { description: 'Sin un turno en curso (NO_ACTIVE_SHIFT)' },
        },
      },
    },
    '/admin/drivers': {
      get: {
        tags: ['ADM'],
        summary: 'Listar conductores (ADM-02)',
        operationId: 'listDrivers',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'pageSize', in: 'query', schema: { type: 'integer', default: 20 } },
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['ACTIVE', 'DISABLED'] } },
        ],
        responses: {
          200: { description: 'Lista paginada de conductores' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
        },
      },
      post: {
        tags: ['ADM'],
        summary: 'Crear conductor (C07, C72)',
        operationId: 'createDriver',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateDriverRequest' } },
          },
        },
        responses: {
          201: {
            description:
              'Conductor creado; el enlace de activación (72 h, un solo uso) se envía por correo y no viaja en la respuesta',
          },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          409: { description: 'Correo o RUT duplicados' },
        },
      },
    },
    '/admin/drivers/{id}': {
      get: {
        tags: ['ADM'],
        summary: 'Detalle de conductor con turnos próximos (ADM-02)',
        operationId: 'getDriver',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: {
            description: 'Detalle del conductor con sus turnos programados o en curso',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    driverId: { type: 'integer' },
                    rut: { type: 'string' },
                    name: { type: 'string' },
                    email: { type: 'string' },
                    phone: { type: ['string', 'null'] },
                    accountStatus: { type: 'string' },
                    twoFactorEnabled: { type: 'boolean' },
                    verifiedAt: { type: ['string', 'null'], format: 'date-time' },
                    createdAt: { type: 'string', format: 'date-time' },
                    shifts: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          id: { type: 'integer' },
                          status: { type: 'string', enum: ['SCHEDULED', 'IN_PROGRESS'] },
                          scheduledStart: { type: 'string', format: 'date-time' },
                          scheduledEnd: { type: 'string', format: 'date-time' },
                          actualStart: { type: ['string', 'null'], format: 'date-time' },
                          vehicleId: { type: 'integer' },
                          vehicleIdentifier: { type: ['string', 'null'] },
                          trips: {
                            type: 'array',
                            items: {
                              type: 'object',
                              properties: {
                                id: { type: 'integer' },
                                sequence: { type: 'integer' },
                                status: {
                                  type: 'string',
                                  enum: ['SCHEDULED', 'IN_PROGRESS', 'FINISHED', 'CANCELLED'],
                                },
                                scheduledStart: { type: 'string', format: 'date-time' },
                                actualStart: { type: ['string', 'null'], format: 'date-time' },
                                routeId: { type: 'integer' },
                                direction: {
                                  type: ['string', 'null'],
                                  enum: ['OUTBOUND', 'INBOUND', null],
                                },
                                lineCode: { type: ['string', 'null'] },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Conductor no encontrado' },
        },
      },
      patch: {
        tags: ['ADM'],
        summary: 'Editar conductor (ADM-02, C72)',
        operationId: 'updateDriver',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdateDriverRequest' } },
          },
        },
        responses: {
          200: { description: 'Conductor actualizado' },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Conductor no encontrado' },
          409: { description: 'RUT duplicado' },
        },
      },
    },
    '/notifications': {
      get: {
        tags: ['NTF'],
        summary: 'Bandeja de avisos propia (NTF-01 a NTF-03)',
        description:
          'Cuenta o invitado. Del más nuevo al más antiguo. `unread=true` sirve también para el contador de no leídos (`total`); «marcar todos» (`POST /notifications/read-all`) lo deja en 0. Cada aviso trae `relatedType` y `relatedId` para abrir el viaje, la línea, el turno, el vehículo o la incidencia.',
        operationId: 'listNotifications',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'pageSize', in: 'query', schema: { type: 'integer', default: 20 } },
          { name: 'unread', in: 'query', schema: { type: 'boolean' } },
          { name: 'type', in: 'query', schema: { $ref: '#/components/schemas/NotificationType' } },
        ],
        responses: {
          200: { description: 'Lista paginada de avisos' },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
        },
      },
    },
    '/notifications/read-all': {
      post: {
        tags: ['NTF'],
        summary: 'Marcar todos los avisos propios como leídos',
        description:
          'Cuenta o invitado. Idempotente: solo actualiza los no leídos y conserva la fecha de los ya leídos. Sin cuerpo.',
        operationId: 'markAllNotificationsRead',
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: 'Cantidad de avisos que pasaron a leídos',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['updated'],
                  properties: { updated: { type: 'integer' } },
                },
              },
            },
          },
          401: { $ref: '#/components/responses/Unauthorized' },
        },
      },
    },
    '/notifications/{id}/read': {
      post: {
        tags: ['NTF'],
        summary: 'Marcar un aviso como leído',
        description:
          'Idempotente: conserva la primera fecha de lectura. No cambia el estado de la incidencia, el vehículo ni el turno relacionados (NTF-03, C73).',
        operationId: 'markNotificationRead',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Aviso con `readAt`' },
          401: { $ref: '#/components/responses/Unauthorized' },
          404: { description: 'El aviso no existe o es de otro usuario' },
        },
      },
    },
    '/notifications/{id}': {
      delete: {
        tags: ['NTF'],
        summary: 'Borrar un aviso propio (C82)',
        operationId: 'deleteNotification',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: '`{ deleted: true }`' },
          401: { $ref: '#/components/responses/Unauthorized' },
          404: { description: 'El aviso no existe o es de otro usuario' },
        },
      },
    },
    '/push-tokens': {
      post: {
        tags: ['NTF'],
        summary: 'Registrar el token de Expo Push del dispositivo (C02)',
        description:
          'Alta o actualización por `token`. Si el dispositivo cambia de cuenta o de invitado, el token pasa al nuevo dueño. Cada dueño conserva sus 10 tokens más recientes (el más antiguo cede su lugar). Los tokens se borran al cerrar la sesión que los registró y todos los del usuario al cambiar la contraseña o deshabilitar la cuenta: la app los registra de nuevo al iniciar sesión. Los que no se registran en 90 días se purgan. En Android el push no funciona en Expo Go (SDK 53 en adelante): hace falta un development build; mientras tanto los avisos llegan por la bandeja y por Socket.IO (`notification:new`).',
        operationId: 'registerPushToken',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['token', 'platform'],
                properties: {
                  token: { type: 'string', example: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]' },
                  platform: { type: 'string', enum: ['ANDROID', 'IOS'] },
                },
              },
            },
          },
        },
        responses: {
          201: { description: '`{ registered: true }`' },
          400: { description: 'Token que no es de Expo (INVALID_PUSH_TOKEN) o cuerpo inválido' },
          401: { $ref: '#/components/responses/Unauthorized' },
          429: { $ref: '#/components/responses/RateLimited' },
        },
      },
    },
    '/push-tokens/{token}': {
      delete: {
        tags: ['NTF'],
        summary: 'Quitar el token del dispositivo, p. ej. al cerrar sesión (C16)',
        operationId: 'removePushToken',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'token',
            in: 'path',
            required: true,
            description: 'Token codificado en la URL (lleva corchetes).',
            schema: { type: 'string' },
          },
        ],
        responses: {
          200: { description: '`{ deleted: true }`' },
          401: { $ref: '#/components/responses/Unauthorized' },
          404: { description: 'El token no está registrado para este usuario' },
        },
      },
    },
    '/admin/drivers/{id}/resend-activation': {
      post: {
        tags: ['ADM'],
        summary: 'Reenviar el enlace de activación a un conductor sin contraseña (C07)',
        description:
          'Genera un enlace nuevo de 72 h y un solo uso que invalida el anterior. Se envía solo por correo: el token no viaja en la respuesta.',
        operationId: 'resendDriverActivation',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Enlace reenviado (`activationSent: true`)' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Conductor no encontrado' },
          409: {
            description:
              'La cuenta ya fue activada (ALREADY_ACTIVATED) o está deshabilitada (USER_DISABLED)',
          },
        },
      },
    },
    '/admin/users/{id}/disable': {
      post: {
        tags: ['ADM'],
        summary: 'Deshabilitar cuenta de usuario o conductor (C26, C71)',
        operationId: 'disableUser',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
          forceParameter,
        ],
        responses: {
          200: { description: 'Cuenta deshabilitada y sesiones revocadas' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Cuenta no encontrada' },
          409: {
            description:
              'Turno en curso (ACTIVE_SHIFT, no se confirma con force), turnos programados (SHIFTS_IN_PROGRESS, requiere force=true) o intento de auto-deshabilitación',
          },
        },
      },
    },
    '/admin/users/{id}/enable': {
      post: {
        tags: ['ADM'],
        summary: 'Rehabilitar cuenta de usuario o conductor (C26)',
        operationId: 'enableUser',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Cuenta rehabilitada' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Cuenta no encontrada' },
          409: { description: 'La cuenta ya está activa' },
        },
      },
    },
    '/admin/users/{id}/reset-2fa': {
      post: {
        tags: ['ADM'],
        summary: 'Restablecer verificación en dos pasos (C13)',
        operationId: 'resetTwoFactor',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: '2FA desactivada' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Cuenta no encontrada' },
          409: { description: 'La cuenta no tenía 2FA activa' },
        },
      },
    },
    '/admin/vehicles': {
      get: {
        tags: ['ADM'],
        summary: 'Listar vehículos (ADM-02)',
        operationId: 'listVehicles',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'pageSize', in: 'query', schema: { type: 'integer', default: 20 } },
          {
            name: 'status',
            in: 'query',
            schema: {
              type: 'string',
              enum: [
                'OPERATIONAL',
                'OPERATIONAL_WITH_OBSERVATIONS',
                'MAINTENANCE',
                'OUT_OF_SERVICE',
              ],
            },
          },
          { name: 'isEnabled', in: 'query', schema: { type: 'boolean' } },
        ],
        responses: {
          200: { description: 'Lista paginada de vehículos' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
        },
      },
      post: {
        tags: ['ADM'],
        summary: 'Crear vehículo (C45, C72)',
        operationId: 'createVehicle',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateVehicleRequest' } },
          },
        },
        responses: {
          201: { description: 'Vehículo creado con link_code de QR' },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          409: { description: 'Número interno o patente duplicados' },
        },
      },
    },
    '/admin/vehicles/{id}': {
      patch: {
        tags: ['ADM'],
        summary: 'Editar vehículo o habilitar/deshabilitar (C70, C71)',
        operationId: 'updateVehicle',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
          forceParameter,
        ],
        requestBody: {
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdateVehicleRequest' } },
          },
        },
        responses: {
          200: { description: 'Vehículo actualizado' },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Vehículo no encontrado' },
          409: {
            description:
              'Patente o número duplicados; turno en curso (ACTIVE_SHIFT, no se confirma con force) o turnos programados (SHIFTS_IN_PROGRESS, requiere force=true)',
          },
        },
      },
    },
    '/admin/vehicles/{id}/regenerate-link-code': {
      post: {
        tags: ['ADM'],
        summary: 'Regenerar link_code de un vehículo (C45)',
        operationId: 'regenerateLinkCode',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Código QR regenerado' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Vehículo no encontrado' },
        },
      },
    },
    '/admin/vehicles/{id}/status-changes': {
      get: {
        tags: ['ADM'],
        summary: 'Historial de estados del vehículo: fecha, responsable y motivo (ADM-02, C58)',
        operationId: 'listVehicleStatusChanges',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'pageSize', in: 'query', schema: { type: 'integer', default: 20 } },
        ],
        responses: {
          200: { description: 'Lista paginada, del cambio más reciente al más antiguo' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Vehículo no encontrado' },
        },
      },
    },
    '/admin/vehicles/{id}/status': {
      post: {
        tags: ['ADM'],
        summary: 'Cambiar estado del vehículo por el administrador (C59)',
        operationId: 'setAdminVehicleStatus',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['status'],
                properties: {
                  status: { type: 'string', enum: ['MAINTENANCE', 'OPERATIONAL'] },
                  reason: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Estado actualizado' },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Vehículo no encontrado' },
          409: { description: 'Transición inválida' },
        },
      },
    },
    '/admin/shifts': {
      get: {
        tags: ['ADM'],
        summary: 'Listar turnos (ADM-03)',
        operationId: 'listShifts',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'pageSize', in: 'query', schema: { type: 'integer', default: 20 } },
          {
            name: 'status',
            in: 'query',
            schema: {
              type: 'string',
              enum: ['SCHEDULED', 'IN_PROGRESS', 'FINISHED', 'CANCELLED', 'NOT_PERFORMED'],
            },
          },
          { name: 'driverId', in: 'query', schema: { type: 'integer' } },
        ],
        responses: {
          200: { description: 'Lista paginada de turnos' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
        },
      },
      post: {
        tags: ['ADM'],
        summary: 'Crear turno con sus viajes y notificar al conductor (C75, C76)',
        operationId: 'createShift',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateShiftRequest' } },
          },
        },
        responses: {
          201: { description: 'Turno creado' },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Conductor, vehículo o recorrido no encontrado' },
          409: {
            description:
              'Superposición de turnos; conductor o vehículo no disponible; recorrido desactivado (ROUTE_INACTIVE), de línea desactivada (LINE_INACTIVE) o con trazado fallido (ROUTE_GEOMETRY_FAILED)',
          },
        },
      },
    },
    '/admin/shifts/{id}': {
      get: {
        tags: ['ADM'],
        summary: 'Detalle de un turno con sus viajes (ADM-03)',
        operationId: 'getShift',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Detalle del turno' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Turno no encontrado' },
        },
      },
      put: {
        tags: ['ADM'],
        summary: 'Editar turno programado (C75, C76)',
        operationId: 'updateShift',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  driverId: { type: 'integer' },
                  vehicleId: { type: 'integer' },
                  scheduledStart: { type: 'string', format: 'date-time' },
                  scheduledEnd: { type: 'string', format: 'date-time' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Turno actualizado' },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Turno no encontrado' },
          409: { description: 'Superposición o turno no programado' },
        },
      },
    },
    '/admin/shifts/{id}/cancel': {
      post: {
        tags: ['ADM'],
        summary: 'Cancelar turno programado (C75)',
        operationId: 'cancelShift',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Turno cancelado y viajes marcados NOT_PERFORMED' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Turno no encontrado' },
          409: { description: 'Un turno en curso no se cancela' },
        },
      },
    },
    '/admin/shifts/{id}/trips': {
      post: {
        tags: ['ADM'],
        summary: 'Agregar viaje a un turno (C75, C76)',
        operationId: 'addTripToShift',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['routeId', 'scheduledStart'],
                properties: {
                  routeId: { type: 'integer' },
                  scheduledStart: { type: 'string', format: 'date-time' },
                  sequence: { type: 'integer' },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Viaje agregado al turno' },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Turno o recorrido no encontrado' },
          409: { description: 'Horario fuera del turno o secuencia duplicada' },
        },
      },
    },
    '/admin/trips/{id}': {
      put: {
        tags: ['ADM'],
        summary: 'Editar viaje programado (C75, C76)',
        operationId: 'updateTrip',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  routeId: { type: 'integer' },
                  scheduledStart: { type: 'string', format: 'date-time' },
                  sequence: { type: 'integer' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Viaje actualizado' },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Viaje no encontrado' },
          409: { description: 'Viaje no programado o conflicto de horario' },
        },
      },
    },
    '/admin/trips/{id}/cancel': {
      post: {
        tags: ['ADM'],
        summary: 'Cancelar viaje por el administrador (C55)',
        description:
          'Si el viaje estaba en curso cierra sus vinculaciones y solicitudes con TRIP_CANCELLED, publica request:status en trip:{tripId} y publica trip:ended ({ tripId, lineId, status, endReason, endedAt }) por Socket.IO en las salas line:{lineId}, trip:{tripId} y admin. Si estaba programado no publica trip:ended.',
        operationId: 'cancelTripByAdmin',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: {
            description: 'Viaje cancelado (cierra vínculos y solicitudes si estaba en curso)',
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Viaje no encontrado' },
          409: { description: 'Viaje ya finalizado o cancelado' },
        },
      },
    },
    '/admin/shifts/{id}/vehicle': {
      post: {
        tags: ['ADM'],
        summary: 'Reasignar vehículo de un turno (C60, C75)',
        operationId: 'reassignShiftVehicle',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['vehicleId'],
                properties: { vehicleId: { type: 'integer' } },
              },
            },
          },
        },
        responses: {
          200: { description: 'Vehículo reasignado' },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Turno o vehículo no encontrado' },
          409: { description: 'Vehículo no operativo o superposición' },
        },
      },
    },
    '/admin/lines': {
      get: {
        tags: ['ADM'],
        summary: 'Listar todas las líneas, también las desactivadas (ADM-01)',
        description:
          'Igual que GET /lines, pero incluye las líneas INACTIVE para que el admin pueda reactivarlas.',
        operationId: 'listAdminLines',
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: 'Arreglo de líneas ordenadas por código',
            content: {
              'application/json': {
                schema: { type: 'array', items: { $ref: '#/components/schemas/LineSummary' } },
              },
            },
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
        },
      },
      post: {
        tags: ['ADM'],
        summary: 'Crear línea de transporte (ADM-01, C65)',
        operationId: 'createLine',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['code', 'name', 'color'],
                properties: {
                  code: { type: 'string' },
                  name: { type: 'string' },
                  color: { type: 'string', example: '#E53935' },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Línea creada' },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          409: { description: 'Código de línea duplicado' },
        },
      },
    },
    '/admin/lines/{id}': {
      get: {
        tags: ['ADM'],
        summary: 'Detalle de cualquier línea, también desactivada (ADM-01)',
        description:
          'Igual que GET /lines/{id}, sin ocultar las líneas INACTIVE. Trae los recorridos activos e inactivos.',
        operationId: 'getAdminLine',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: 'Detalle de la línea',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/LineDetail' } },
            },
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { $ref: '#/components/responses/NotFound' },
        },
      },
      patch: {
        tags: ['ADM'],
        summary: 'Editar línea (ADM-01)',
        operationId: 'updateLine',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  color: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Línea actualizada' },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Línea no encontrada' },
        },
      },
      delete: {
        tags: ['ADM'],
        summary: 'Eliminar línea nunca usada (C69)',
        operationId: 'deleteLine',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Línea eliminada' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Línea no encontrada' },
          409: { description: 'La línea tiene recorridos asociados (IN_USE)' },
        },
      },
    },
    '/admin/lines/{id}/deactivate': {
      post: {
        tags: ['ADM'],
        summary: 'Desactivar línea de transporte (C66, C67)',
        operationId: 'deactivateLine',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
          forceParameter,
        ],
        responses: {
          200: { description: 'Línea desactivada' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Línea no encontrada' },
          409: { description: 'Viajes futuros afectados (requiere force=true)' },
        },
      },
    },
    '/admin/stops': {
      get: {
        tags: ['ADM'],
        summary: 'Listar todos los paraderos, también los desactivados (ADM-01, C40)',
        description:
          'Sin filtros ni paginación (el panel pagina en el cliente). Cada paradero trae la ficha completa.',
        operationId: 'listAdminStops',
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: 'Arreglo de paraderos ordenados por código',
            content: {
              'application/json': {
                schema: { type: 'array', items: { $ref: '#/components/schemas/AdminStop' } },
              },
            },
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
        },
      },
      post: {
        tags: ['ADM'],
        summary: 'Crear paradero (ADM-01, C40)',
        operationId: 'createStop',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                allOf: [
                  {
                    type: 'object',
                    required: ['code', 'name', 'latitude', 'longitude'],
                    properties: {
                      code: { type: 'string' },
                      name: { type: 'string' },
                      latitude: { type: 'number' },
                      longitude: { type: 'number' },
                    },
                  },
                  { $ref: '#/components/schemas/StopCatalogFields' },
                ],
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Paradero creado; sin sector, se deduce de la latitud',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/AdminStop' } },
            },
          },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          409: { description: 'Código de paradero duplicado' },
        },
      },
    },
    '/admin/stops/{id}': {
      patch: {
        tags: ['ADM'],
        summary: 'Editar o activar/desactivar paradero (C40, C66)',
        operationId: 'updateStop',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          content: {
            'application/json': {
              schema: {
                allOf: [
                  {
                    type: 'object',
                    properties: {
                      name: { type: 'string' },
                      latitude: { type: 'number' },
                      longitude: { type: 'number' },
                      isActive: { type: 'boolean' },
                    },
                  },
                  { $ref: '#/components/schemas/StopCatalogFields' },
                ],
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Paradero actualizado',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/AdminStop' } },
            },
          },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Paradero no encontrado' },
          409: { description: 'No se puede desactivar un paradero en recorridos activos' },
        },
      },
      delete: {
        tags: ['ADM'],
        summary: 'Eliminar paradero nunca usado (C69)',
        operationId: 'deleteStop',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Paradero eliminado' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Paradero no encontrado' },
          409: { description: 'El paradero está en recorridos (IN_USE)' },
        },
      },
    },
    '/admin/routes': {
      post: {
        tags: ['ADM'],
        summary: 'Crear recorrido de ida o vuelta (C36, C68)',
        operationId: 'createRoute',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['lineId', 'direction', 'stops', 'schedules'],
                properties: {
                  lineId: { type: 'integer' },
                  direction: { type: 'string', enum: ['OUTBOUND', 'INBOUND'] },
                  stops: {
                    type: 'array',
                    items: { type: 'object', properties: { stopId: { type: 'integer' } } },
                  },
                  schedules: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        dayOfWeek: { type: 'integer' },
                        startTime: { type: 'string' },
                        endTime: { type: 'string' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Recorrido creado con geometría PENDING' },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Línea o paradero no encontrado' },
          409: { description: 'Sentido duplicado o paraderos repetidos' },
        },
      },
    },
    '/admin/routes/{id}': {
      put: {
        tags: ['ADM'],
        summary: 'Editar recorrido y horarios (C65)',
        operationId: 'updateRoute',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  stops: {
                    type: 'array',
                    items: { type: 'object', properties: { stopId: { type: 'integer' } } },
                  },
                  schedules: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        dayOfWeek: { type: 'integer' },
                        startTime: { type: 'string' },
                        endTime: { type: 'string' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description:
              'Recorrido actualizado (si cambiaron paraderos la geometría vuelve a PENDING)',
          },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Recorrido no encontrado' },
        },
      },
      delete: {
        tags: ['ADM'],
        summary: 'Eliminar recorrido nunca usado (C69)',
        operationId: 'deleteRoute',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Recorrido eliminado' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Recorrido no encontrado' },
          409: { description: 'El recorrido tiene viajes asociados (IN_USE)' },
        },
      },
    },
    '/admin/routes/{id}/deactivate': {
      post: {
        tags: ['ADM'],
        summary: 'Desactivar un recorrido (ADM-01, C66, C69)',
        operationId: 'deactivateRoute',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
          forceParameter,
        ],
        responses: {
          200: { description: 'Recorrido desactivado; los viajes en curso siguen' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Recorrido no encontrado' },
          409: {
            description:
              'Ya está desactivado, o tiene viajes programados (ROUTE_HAS_FUTURE_TRIPS; requiere force=true)',
          },
        },
      },
    },
    '/admin/routes/{id}/reactivate': {
      post: {
        tags: ['ADM'],
        summary: 'Reactivar un recorrido desactivado (ADM-01)',
        operationId: 'reactivateRoute',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Recorrido activo de nuevo' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Recorrido no encontrado' },
          409: { description: 'El recorrido ya está activo' },
        },
      },
    },
    '/admin/incidents': {
      get: {
        tags: ['ADM'],
        summary: 'Listar incidencias de la operación (ADM-04, C61)',
        operationId: 'listIncidents',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'pageSize', in: 'query', schema: { type: 'integer', default: 20 } },
          {
            name: 'status',
            in: 'query',
            schema: { type: 'string', enum: ['OPEN', 'REVIEWED', 'RESOLVED'] },
          },
          {
            name: 'severity',
            in: 'query',
            schema: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH'] },
          },
          { name: 'type', in: 'query', schema: { type: 'string', enum: ['VEHICLE', 'ROUTE'] } },
        ],
        responses: {
          200: {
            description:
              'Lista paginada de incidencias, con driverName, vehicleIdentifier y el revisor (reviewedBy y reviewerName, null si nadie la revisó)',
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
        },
      },
    },
    '/admin/incidents/{id}': {
      get: {
        tags: ['ADM'],
        summary: 'Detalle de una incidencia (ADM-04)',
        operationId: 'getIncident',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: {
            description:
              'Detalle de la incidencia, con driverName, vehicleIdentifier y el revisor (reviewedBy y reviewerName, null si nadie la revisó)',
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Incidencia no encontrada' },
        },
      },
    },
    '/admin/incidents/{id}/review': {
      post: {
        tags: ['ADM'],
        summary: 'Revisar incidencia por el administrador (C73)',
        operationId: 'reviewIncident',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: { adminNote: { type: 'string', maxLength: 1000 } },
              },
            },
          },
        },
        responses: {
          200: { description: 'Incidencia marcada como REVIEWED, con reviewedBy y reviewerName' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Incidencia no encontrada' },
          409: {
            description: 'INCIDENT_NOT_OPEN: solo una incidencia abierta se marca como revisada',
          },
        },
      },
    },
    '/admin/incidents/{id}/resolve': {
      post: {
        tags: ['ADM'],
        summary: 'Resolver incidencia (ciclo de vida)',
        operationId: 'resolveIncident',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: { adminNote: { type: 'string', maxLength: 1000 } },
              },
            },
          },
        },
        responses: {
          200: { description: 'Incidencia marcada como RESOLVED, con reviewedBy y reviewerName' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Incidencia no encontrada' },
          409: { description: 'CONFLICT: la incidencia ya está resuelta' },
        },
      },
    },
    '/admin/incidents/{id}/notify-drivers': {
      post: {
        tags: ['ADM'],
        summary: 'Escalar incidencia a conductores con viaje en el recorrido (C61)',
        operationId: 'notifyDriversOfIncident',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: {
            description: 'Incidencia con driversNotifiedAt y notifiedCount (conductores avisados)',
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Incidencia no encontrada' },
          409: {
            description:
              'INCIDENT_RESOLVED (incidencia resuelta), ALREADY_NOTIFIED (conductores ya avisados), INCIDENT_WITHOUT_TRIP (sin viaje asociado) o NO_DRIVERS_TO_NOTIFY (sin otros conductores con viaje en curso en el recorrido)',
          },
        },
      },
    },
    '/admin/incidents/{id}/notify-passengers': {
      post: {
        tags: ['ADM'],
        summary: 'Escalar incidencia a pasajeros y favoritos (C80)',
        operationId: 'notifyPassengersOfIncident',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: {
            description:
              'Incidencia con notifiedCount (pasajeros avisados); passengersNotifiedAt solo se marca si notifiedCount > 0',
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Incidencia no encontrada' },
          409: {
            description:
              'INCIDENT_RESOLVED (incidencia resuelta), ALREADY_NOTIFIED (pasajeros ya avisados) o INCIDENT_WITHOUT_TRIP (sin viaje asociado)',
          },
        },
      },
    },
    '/admin/trip-stops/unregistered': {
      get: {
        tags: ['ADM'],
        summary: 'Listar paraderos sin registro pendientes de revisión (ADM-05, C03)',
        operationId: 'listUnregisteredTripStops',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'pageSize', in: 'query', schema: { type: 'integer', default: 20 } },
        ],
        responses: {
          200: {
            description:
              'Lista paginada de pasos sin registro, con reviewedBy y reviewerName (null si no se revisó)',
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
        },
      },
    },
    '/admin/trip-stops/{id}/review': {
      post: {
        tags: ['ADM'],
        summary: 'Marcar revisado un paradero sin registro (C03)',
        operationId: 'reviewUnregisteredTripStop',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: {
            description: 'Paradero revisado (reviewedBy, reviewerName y reviewedAt registrados)',
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Registro de paradero no encontrado' },
          409: { description: 'Paso no sin registro o ya revisado' },
        },
      },
    },
    '/admin/metrics': {
      get: {
        tags: ['ADM'],
        summary: 'Métricas operativas y de cumplimiento (ADM-06, C78)',
        description:
          'Viajes (planificados, finalizados, cancelados, cumplimiento, puntualidad, atraso promedio, viajes y vehículos activos y `durationVsEstimate`: minutos reales frente a los estimados del recorrido), turnos, incidencias por estado y gravedad, paraderos sin registro pendientes y desvíos de ruta. `from` y `to` acotan por la hora programada de inicio.',
        operationId: 'getOperationMetrics',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'from', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'to', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'lineId', in: 'query', schema: { type: 'integer' } },
        ],
        responses: {
          200: { description: 'Métricas de la operación' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
          404: { description: 'Línea no encontrada' },
        },
      },
    },
    '/admin/stats/overview': {
      get: {
        tags: ['ADM'],
        summary: 'Resumen del panel web: paraderos, pasajeros y solicitudes',
        description:
          'Paraderos por estado y sector, pasajeros (total, altas del mes y altas por mes de los últimos 12 meses en America/Santiago, del más antiguo al actual, con ceros), los 8 paraderos con más solicitudes de parada (sin ceros, de mayor a menor), solicitudes totales y del mes, y líneas activas.',
        operationId: 'getStatsOverview',
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: 'Resumen',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/StatsOverview' } },
            },
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
        },
      },
    },
    '/admin/operation-settings': {
      get: {
        tags: ['ADM'],
        summary: 'Obtener configuración operativa global (C74)',
        operationId: 'getOperationSettings',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Parámetros de operación' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
        },
      },
      put: {
        tags: ['ADM'],
        summary: 'Actualizar tolerancia y umbrales de ubicación (C04, C74)',
        operationId: 'updateOperationSettings',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                description:
                  'Al menos un campo. `lostLocationSeconds` debe quedar mayor que `staleLocationSeconds`. El radio de paso y la distancia mínima de solicitud son de solo lectura.',
                properties: {
                  toleranceMinutes: { type: 'integer', minimum: 0, maximum: 60 },
                  staleLocationSeconds: { type: 'integer', minimum: 5, maximum: 300 },
                  lostLocationSeconds: { type: 'integer', minimum: 10, maximum: 600 },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Configuración actualizada' },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { description: 'Se requiere rol ADMIN' },
        },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    responses: {
      BadRequest: {
        description: 'Solicitud inválida',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
      },
      Unauthorized: {
        description: 'No autenticado o credenciales inválidas',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
      },
      NotFound: {
        description: 'Recurso no encontrado',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
      },
      Conflict: {
        description: 'Conflicto con el estado actual',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
      },
      RateLimited: {
        description: 'Límite de solicitudes superado (por IP, o por sesión en algunas rutas)',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
      },
    },
    schemas: {
      NotificationType: {
        type: 'string',
        description:
          'STOP_NEXT, TRIP_ENDED_EARLY, TRIP_CANCELLED, ROUTE_INCIDENT, FAVORITE_LINE_SUSPENDED, FAVORITE_LINE_REACTIVATED (pasajero); SHIFT_UPCOMING, ASSIGNMENT_CHANGED, ROUTE_INCIDENT, GPS_LOST, VEHICLE_STATUS_CHANGED (conductor); SHIFT_NOT_STARTED, NEW_INCIDENT, VEHICLE_OUT_OF_SERVICE, LOCATION_STALE (administrador).',
        enum: [
          'STOP_NEXT',
          'TRIP_ENDED_EARLY',
          'TRIP_CANCELLED',
          'ROUTE_INCIDENT',
          'FAVORITE_LINE_SUSPENDED',
          'FAVORITE_LINE_REACTIVATED',
          'SHIFT_UPCOMING',
          'ASSIGNMENT_CHANGED',
          'GPS_LOST',
          'VEHICLE_STATUS_CHANGED',
          'SHIFT_NOT_STARTED',
          'NEW_INCIDENT',
          'VEHICLE_OUT_OF_SERVICE',
          'LOCATION_STALE',
        ],
      },
      LineSummary: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          code: { type: 'string', example: '101' },
          name: { type: 'string' },
          color: { type: 'string', example: '#E53935' },
          status: { type: 'string', enum: ['ACTIVE', 'SUSPENDED'] },
          statusReason: { type: ['string', 'null'] },
          expectedResumeAt: { type: ['string', 'null'], format: 'date-time' },
          inServiceNow: {
            type: 'boolean',
            description: '¿Algún recorrido dentro de su horario hoy (hora de Chile)?',
          },
          endpoints: {
            type: 'object',
            properties: {
              start: { $ref: '#/components/schemas/StopRef' },
              end: { $ref: '#/components/schemas/StopRef' },
            },
          },
          routes: {
            type: 'array',
            description:
              'Recorridos de la línea, solo lo necesario para elegir uno; el detalle trae trazado, horarios y paraderos',
            items: {
              type: 'object',
              properties: {
                id: { type: 'integer' },
                direction: { type: 'string', enum: ['OUTBOUND', 'INBOUND'] },
                isActive: { type: 'boolean' },
                geometryStatus: { type: 'string', enum: ['PENDING', 'READY', 'FAILED'] },
              },
            },
          },
        },
      },
      LineDetail: {
        allOf: [
          { $ref: '#/components/schemas/LineSummary' },
          {
            type: 'object',
            properties: {
              routes: { type: 'array', items: { $ref: '#/components/schemas/RouteDetail' } },
            },
          },
        ],
      },
      RouteDetail: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          direction: { type: 'string', enum: ['OUTBOUND', 'INBOUND'] },
          isActive: { type: 'boolean' },
          geometryStatus: { type: 'string', enum: ['PENDING', 'READY', 'FAILED'] },
          geometry: {
            nullable: true,
            description: 'GeoJSON del trazado (null hasta calcular, C35)',
          },
          distanceM: { type: ['integer', 'null'] },
          estimatedDurationS: { type: ['integer', 'null'] },
          schedules: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                dayOfWeek: { type: 'integer', minimum: 0, maximum: 6 },
                startTime: { type: 'string', example: '06:30' },
                endTime: { type: 'string', example: '22:30' },
              },
            },
          },
          stops: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                stopOrder: { type: 'integer' },
                stop: { $ref: '#/components/schemas/Stop' },
              },
            },
          },
        },
      },
      StopRef: {
        type: ['object', 'null'],
        properties: { code: { type: 'string' }, name: { type: 'string' } },
      },
      Stop: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          code: { type: 'string' },
          name: { type: 'string' },
          latitude: { type: 'number' },
          longitude: { type: 'number' },
          distanceM: { type: 'integer', description: 'Solo cuando se filtra por cercanía' },
        },
      },
      StopCatalogFields: {
        type: 'object',
        description: 'Ficha del paradero: todo opcional; null o texto vacío borra el valor.',
        properties: {
          sector: { type: 'string', enum: ['NORTE', 'CENTRO', 'SUR'] },
          description: { type: ['string', 'null'], maxLength: 600 },
          address: { type: ['string', 'null'], maxLength: 120 },
          amenities: {
            type: ['array', 'null'],
            maxItems: 10,
            items: { type: 'string', minLength: 1, maxLength: 40 },
          },
          accessibility: { type: ['string', 'null'], maxLength: 200 },
          landmark: { type: ['string', 'null'], maxLength: 120 },
          imageUrl: {
            type: ['string', 'null'],
            format: 'uri',
            maxLength: 255,
            description: 'URL http o https',
          },
        },
      },
      AdminStop: {
        type: 'object',
        required: [
          'id',
          'code',
          'name',
          'latitude',
          'longitude',
          'isActive',
          'sector',
          'description',
          'address',
          'amenities',
          'accessibility',
          'landmark',
          'imageUrl',
          'createdAt',
        ],
        properties: {
          id: { type: 'integer' },
          code: { type: 'string' },
          name: { type: 'string' },
          latitude: { type: 'number' },
          longitude: { type: 'number' },
          isActive: { type: 'boolean' },
          sector: { type: 'string', enum: ['NORTE', 'CENTRO', 'SUR'] },
          description: { type: ['string', 'null'] },
          address: { type: ['string', 'null'] },
          amenities: { type: 'array', items: { type: 'string' } },
          accessibility: { type: ['string', 'null'] },
          landmark: { type: ['string', 'null'] },
          imageUrl: { type: ['string', 'null'] },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      StatsOverview: {
        type: 'object',
        properties: {
          stops: {
            type: 'object',
            properties: {
              total: { type: 'integer' },
              active: { type: 'integer' },
              inactive: { type: 'integer' },
              bySector: {
                type: 'object',
                properties: {
                  NORTE: { type: 'integer' },
                  CENTRO: { type: 'integer' },
                  SUR: { type: 'integer' },
                },
              },
            },
          },
          passengers: {
            type: 'object',
            properties: { total: { type: 'integer' }, newThisMonth: { type: 'integer' } },
          },
          passengersByMonth: {
            type: 'array',
            minItems: 12,
            maxItems: 12,
            items: {
              type: 'object',
              properties: {
                month: { type: 'string', example: '2026-01' },
                count: { type: 'integer' },
              },
            },
          },
          topRequestedStops: {
            type: 'array',
            maxItems: 8,
            items: {
              type: 'object',
              properties: {
                stopId: { type: 'integer' },
                code: { type: 'string' },
                name: { type: 'string' },
                sector: { type: 'string', enum: ['NORTE', 'CENTRO', 'SUR'] },
                count: { type: 'integer' },
              },
            },
          },
          stopRequests: {
            type: 'object',
            properties: { total: { type: 'integer' }, thisMonth: { type: 'integer' } },
          },
          linesActive: { type: 'integer' },
        },
      },
      StopDetail: {
        allOf: [
          { $ref: '#/components/schemas/Stop' },
          {
            type: 'object',
            properties: {
              isActive: { type: 'boolean' },
              lines: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    lineId: { type: 'integer' },
                    code: { type: 'string' },
                    name: { type: 'string' },
                    color: { type: 'string' },
                    direction: { type: 'string', enum: ['OUTBOUND', 'INBOUND'] },
                    routeId: { type: 'integer' },
                  },
                },
              },
            },
          },
        ],
      },
      SearchResult: {
        type: 'object',
        properties: {
          lines: { type: 'array', items: { $ref: '#/components/schemas/LineSummary' } },
          stops: { type: 'array', items: { $ref: '#/components/schemas/Stop' } },
        },
      },
      UserProfile: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          role: { type: 'string', enum: ['PASSENGER', 'DRIVER', 'ADMIN'] },
          name: { type: 'string' },
          alias: { type: ['string', 'null'] },
          email: { type: ['string', 'null'] },
          phone: { type: ['string', 'null'] },
          authProvider: { type: 'string', enum: ['EMAIL', 'PHONE', 'GOOGLE'] },
          photoUrl: {
            type: ['string', 'null'],
            description:
              '/uploads/profiles/<idUsuario>/<32 hex>.jpg. Pídela con la cabecera Authorization: solo la ven su dueño y los administradores. Cambia al reemplazar la foto',
          },
          verifiedAt: { type: ['string', 'null'], format: 'date-time' },
          twoFactorEnabled: { type: 'boolean' },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      HealthResponse: {
        type: 'object',
        required: ['status', 'uptimeSeconds', 'timestamp'],
        properties: {
          status: { type: 'string', example: 'ok' },
          uptimeSeconds: { type: 'integer', example: 42 },
          timestamp: { type: 'string', format: 'date-time' },
        },
      },
      Error: {
        type: 'object',
        required: ['error'],
        properties: {
          error: {
            type: 'object',
            required: ['code', 'message'],
            properties: {
              code: { type: 'string', example: 'NOT_FOUND' },
              message: { type: 'string', example: 'Recurso no encontrado' },
              details: { nullable: true, description: 'Detalle según el tipo de error' },
            },
          },
        },
      },
      PagedList: {
        type: 'object',
        required: ['items', 'total', 'page', 'pageSize'],
        properties: {
          items: { type: 'array', items: {} },
          total: { type: 'integer', example: 57 },
          page: { type: 'integer', example: 1 },
          pageSize: { type: 'integer', example: 20 },
        },
      },
      LocationBatch: {
        type: 'object',
        required: ['locations'],
        properties: {
          locations: {
            type: 'array',
            minItems: 1,
            maxItems: 100,
            items: { $ref: '#/components/schemas/LocationReading' },
          },
        },
      },
      LocationReading: {
        type: 'object',
        required: ['latitude', 'longitude', 'recordedAt'],
        properties: {
          latitude: { type: 'number', example: -23.6465 },
          longitude: { type: 'number', example: -70.395 },
          accuracyM: {
            type: 'number',
            description: 'Precisión del GPS; las lecturas peores que 50 m se descartan (C03)',
          },
          recordedAt: {
            type: 'string',
            format: 'date-time',
            description:
              'Hora de la lectura según el dispositivo. Se descarta si supera la hora del servidor en más de 60 s',
          },
        },
      },
      DetectedStop: {
        type: 'object',
        properties: {
          tripStopId: { type: 'integer' },
          stopId: { type: 'integer' },
          code: { type: 'string', example: 'P02' },
          name: { type: 'string' },
          passedAt: { type: 'string', format: 'date-time' },
        },
      },
      LocationBatchResult: {
        type: 'object',
        properties: {
          received: { type: 'integer' },
          accepted: { type: 'integer' },
          discardedAccuracy: {
            type: 'integer',
            description: 'Lecturas descartadas por precisión peor que 50 m',
          },
          discardedFuture: {
            type: 'integer',
            description:
              'Lecturas descartadas por tener una hora más de 60 s en el futuro (revisar el reloj del dispositivo)',
          },
          lastPosition: {
            type: ['object', 'null'],
            properties: {
              latitude: { type: 'number' },
              longitude: { type: 'number' },
              at: { type: 'string', format: 'date-time' },
            },
          },
          passed: { type: 'array', items: { $ref: '#/components/schemas/DetectedStop' } },
          unregistered: {
            type: 'array',
            items: { $ref: '#/components/schemas/DetectedStop' },
            description: 'Paraderos saltados sin registro, para revisión del admin (C03)',
          },
          arrivedTerminal: {
            type: 'boolean',
            description:
              'true cuando el lote superó el último paradero; fija arrivedTerminalAt para el cierre automático (C55)',
          },
        },
      },
      LiveVehicle: {
        type: 'object',
        properties: {
          tripId: { type: 'integer' },
          line: {
            type: ['object', 'null'],
            properties: {
              id: { type: 'integer' },
              code: { type: 'string' },
              name: { type: 'string' },
            },
          },
          direction: { type: 'string', enum: ['OUTBOUND', 'INBOUND'] },
          vehicleIdentifier: { type: 'string', example: 'V01' },
          latitude: { type: 'number' },
          longitude: { type: 'number' },
          at: { type: 'string', format: 'date-time' },
          stale: {
            type: 'boolean',
            description:
              'Sin datos entre 30 s y 10 min: se muestra «en gris» con la hora de su última señal (C43)',
          },
          signalLost: {
            type: 'boolean',
            description:
              'Sin señal desde lost_location_seconds (120 s). Solo el monitoreo del admin lo sigue viendo (C43)',
          },
        },
      },
      LineLive: {
        type: 'object',
        properties: {
          line: {
            type: 'object',
            properties: {
              id: { type: 'integer' },
              code: { type: 'string' },
              name: { type: 'string' },
              color: { type: 'string' },
            },
          },
          vehicles: { type: 'array', items: { $ref: '#/components/schemas/LiveVehicle' } },
        },
      },
      CreateLinkage: {
        type: 'object',
        required: ['linkCode', 'method'],
        properties: {
          linkCode: {
            type: 'string',
            example: 'VB-001',
            description: 'Código del QR o tecleado (C45)',
          },
          method: { type: 'string', enum: ['QR', 'CODE'] },
        },
      },
      LinkedTrip: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          line: {
            type: 'object',
            properties: {
              id: { type: 'integer' },
              code: { type: 'string' },
              name: { type: 'string' },
            },
          },
          direction: { type: 'string', enum: ['OUTBOUND', 'INBOUND'] },
          vehicleIdentifier: { type: 'string', example: 'V01' },
        },
      },
      PendingStop: {
        type: 'object',
        properties: {
          tripStopId: { type: 'integer' },
          stopId: { type: 'integer' },
          code: { type: 'string', example: 'P02' },
          name: { type: 'string' },
          stopOrder: { type: 'integer' },
          latitude: { type: 'number' },
          longitude: { type: 'number' },
        },
      },
      LinkageCreated: {
        type: 'object',
        properties: {
          linkage: {
            type: 'object',
            properties: {
              id: { type: 'integer' },
              tripId: { type: 'integer' },
              method: { type: 'string', enum: ['QR', 'CODE'] },
              linkedAt: { type: 'string', format: 'date-time' },
            },
          },
          trip: { $ref: '#/components/schemas/LinkedTrip' },
          stops: { type: 'array', items: { $ref: '#/components/schemas/PendingStop' } },
        },
      },
      LinkageState: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          status: { type: 'string', enum: ['ACTIVE', 'CLOSED'] },
          endReason: {
            type: ['string', 'null'],
            enum: ['UNLINKED', 'TRIP_FINISHED', 'TRIP_CANCELLED', null],
          },
          linkedAt: { type: 'string', format: 'date-time' },
          unlinkedAt: { type: ['string', 'null'], format: 'date-time' },
          trip: {
            type: ['object', 'null'],
            allOf: [{ $ref: '#/components/schemas/LinkedTrip' }],
            properties: {
              position: {
                type: ['object', 'null'],
                description:
                  'Última posición del bus mientras la vinculación está activa (null si está ' +
                  'cerrada o el bus aún no reporta). stale: más antigua que stale_location_seconds.',
                properties: {
                  latitude: { type: 'number' },
                  longitude: { type: 'number' },
                  at: { type: 'string', format: 'date-time' },
                  stale: { type: 'boolean' },
                },
              },
            },
          },
          stops: {
            type: 'array',
            items: { $ref: '#/components/schemas/PendingStop' },
            description: 'Vacío cuando la vinculación está cerrada',
          },
          requests: { type: 'array', items: { $ref: '#/components/schemas/StopRequest' } },
        },
      },
      UnlinkResult: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          unlinkedAt: { type: 'string', format: 'date-time' },
          endReason: { type: 'string', example: 'UNLINKED' },
          closedRequests: {
            type: 'integer',
            description: 'Solicitudes abiertas cerradas con UNLINKED',
          },
        },
      },
      CreateStopRequest: {
        type: 'object',
        required: ['stopId'],
        properties: {
          stopId: { type: 'integer', description: 'Paradero destino, del recorrido de este viaje' },
        },
      },
      StopRequest: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          stopId: { type: 'integer' },
          stop: {
            type: ['object', 'null'],
            properties: { code: { type: 'string' }, name: { type: 'string' } },
          },
          status: { type: 'string', enum: ['SENT', 'NEXT', 'CLOSED'] },
          closeReason: {
            type: ['string', 'null'],
            enum: ['STOP_PASSED', 'UNREGISTERED_PASS', 'UNLINKED', 'CANCELLED_BY_PASSENGER', null],
          },
          requestedAt: { type: 'string', format: 'date-time' },
          closedAt: { type: ['string', 'null'], format: 'date-time' },
        },
      },
      StopRequestResult: {
        type: 'object',
        properties: {
          request: { $ref: '#/components/schemas/StopRequest' },
          duplicated: {
            type: 'boolean',
            description: 'true cuando es un reintento con la misma clave y destino',
          },
        },
      },
      ShiftDetail: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          status: {
            type: 'string',
            enum: ['SCHEDULED', 'IN_PROGRESS', 'FINISHED', 'CANCELLED', 'NOT_PERFORMED'],
          },
          scheduledStart: { type: 'string', format: 'date-time' },
          scheduledEnd: { type: 'string', format: 'date-time' },
          actualStart: { type: ['string', 'null'], format: 'date-time' },
          actualEnd: { type: ['string', 'null'], format: 'date-time' },
          startDelayMin: {
            type: ['integer', 'null'],
            description: 'Atraso de inicio; negativo = adelanto (C62)',
          },
          endedEarly: {
            type: 'boolean',
            description: 'Cerró antes de lo previsto menos la tolerancia (C62)',
          },
          vehicle: {
            type: ['object', 'null'],
            properties: {
              id: { type: 'integer' },
              identifier: { type: 'string', example: 'V04' },
              status: {
                type: 'string',
                enum: [
                  'OPERATIONAL',
                  'OPERATIONAL_WITH_OBSERVATIONS',
                  'MAINTENANCE',
                  'OUT_OF_SERVICE',
                ],
              },
            },
          },
          justification: {
            type: ['string', 'null'],
            description: 'Solo en el detalle del turno propio (C63)',
          },
          trips: { type: 'array', items: { $ref: '#/components/schemas/TripBrief' } },
        },
      },
      TripBrief: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          sequence: { type: 'integer' },
          routeId: { type: 'integer' },
          scheduledStart: { type: 'string', format: 'date-time' },
          actualStart: { type: ['string', 'null'], format: 'date-time' },
          actualEnd: { type: ['string', 'null'], format: 'date-time' },
          status: { type: 'string', enum: ['SCHEDULED', 'IN_PROGRESS', 'FINISHED', 'CANCELLED'] },
          endReason: {
            type: ['string', 'null'],
            enum: [
              'TERMINAL_REACHED',
              'EARLY_FINISH',
              'VEHICLE_OUT_OF_SERVICE',
              'AUTO_CLOSED',
              null,
            ],
          },
          cancelReason: {
            type: ['string', 'null'],
            enum: ['ADMIN', 'NOT_PERFORMED', 'FORCED_DEACTIVATION', null],
          },
          reasonNote: {
            type: ['string', 'null'],
            description: 'Motivo del término anticipado o de la cancelación (C55)',
          },
          startDelayMin: { type: ['integer', 'null'] },
        },
      },
      TripStarted: {
        type: 'object',
        properties: {
          trip: { $ref: '#/components/schemas/TripBrief' },
          stops: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                tripStopId: { type: 'integer' },
                stopId: { type: 'integer' },
                code: { type: 'string' },
                name: { type: 'string' },
                stopOrder: { type: 'integer' },
                latitude: { type: 'number' },
                longitude: { type: 'number' },
                passStatus: { type: 'string', enum: ['PENDING', 'PASSED', 'UNREGISTERED'] },
              },
            },
          },
        },
      },
      StartShiftRequest: {
        type: 'object',
        required: ['vehicleStatus'],
        properties: {
          vehicleStatus: {
            type: 'string',
            enum: ['OPERATIONAL', 'OPERATIONAL_WITH_OBSERVATIONS'],
            description: 'C59/C60: no se puede iniciar con el vehículo fuera de servicio',
          },
          reason: {
            type: 'string',
            description: 'Obligatoria (mínimo 10 caracteres) con observaciones (C58)',
          },
        },
      },
      VehicleStatusRequest: {
        type: 'object',
        required: ['status', 'reason'],
        properties: {
          status: {
            type: 'string',
            enum: ['OPERATIONAL_WITH_OBSERVATIONS', 'OUT_OF_SERVICE'],
            description: 'El conductor no puede volver a operativo ni poner mantenimiento (C59)',
          },
          reason: { type: 'string', minLength: 10, description: 'Descripción obligatoria (C58)' },
        },
      },
      VehicleStatusResult: {
        type: 'object',
        properties: {
          vehicleStatus: { type: 'string' },
          finishedTripId: {
            type: ['integer', 'null'],
            description: 'Viaje cerrado por C60, si había uno en curso',
          },
          closedRequests: {
            type: 'integer',
            description: 'Solicitudes cerradas con TRIP_FINISHED',
          },
        },
      },
      JustificationRequest: {
        type: 'object',
        required: ['justification'],
        properties: {
          justification: { type: 'string', description: 'Una por turno, editable 24 h (C63)' },
        },
      },
      FinishTripRequest: {
        type: 'object',
        properties: {
          reasonNote: {
            type: 'string',
            description:
              'Obligatorio si el viaje no ha llegado al terminal (C55); entonces queda EARLY_FINISH',
          },
        },
      },
      IncidentReported: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          type: { type: 'string', enum: ['VEHICLE', 'ROUTE'] },
          severity: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH'] },
          description: { type: 'string' },
          photoUrl: {
            type: ['string', 'null'],
            description:
              '/uploads/incidents/<idConductor>/<32 hex>.jpg. Pídela con la cabecera Authorization: solo la ven el conductor que reportó la incidencia y los administradores',
          },
          status: { type: 'string', enum: ['OPEN', 'REVIEWED', 'RESOLVED'] },
          tripId: { type: ['integer', 'null'] },
          vehicleId: { type: 'integer' },
          reportedAt: { type: 'string', format: 'date-time' },
        },
      },
      CreateDriverRequest: {
        type: 'object',
        required: ['name', 'email', 'rut'],
        properties: {
          name: { type: 'string' },
          email: { type: 'string', format: 'email' },
          rut: { type: 'string', example: '12345678-9' },
          phone: { type: 'string', example: '+56912345678' },
        },
      },
      UpdateDriverRequest: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          rut: { type: 'string', example: '12345678-9' },
          phone: { type: ['string', 'null'], example: '+56912345678' },
        },
      },
      CreateVehicleRequest: {
        type: 'object',
        required: ['identifier', 'licensePlate', 'capacity'],
        properties: {
          identifier: { type: 'string', example: 'V11' },
          licensePlate: { type: 'string', minLength: 4, maxLength: 12, example: 'ABCD12' },
          capacity: { type: 'integer', example: 30 },
        },
      },
      UpdateVehicleRequest: {
        type: 'object',
        properties: {
          identifier: { type: 'string' },
          licensePlate: { type: 'string', minLength: 4, maxLength: 12 },
          capacity: { type: 'integer' },
          isEnabled: { type: 'boolean' },
        },
      },
      CreateShiftRequest: {
        type: 'object',
        required: ['driverId', 'vehicleId', 'scheduledStart', 'scheduledEnd'],
        properties: {
          driverId: { type: 'integer' },
          vehicleId: { type: 'integer' },
          scheduledStart: { type: 'string', format: 'date-time' },
          scheduledEnd: { type: 'string', format: 'date-time' },
          trips: {
            type: 'array',
            items: {
              type: 'object',
              required: ['routeId', 'scheduledStart'],
              properties: {
                routeId: { type: 'integer' },
                scheduledStart: { type: 'string', format: 'date-time' },
                sequence: { type: 'integer' },
              },
            },
          },
        },
      },
    },
  },
};
