// Esquema OpenAPI base de la API. Se mantiene como objeto estático (sin
// swagger-jsdoc) y cada fase agrega los paths de su módulo.
export const openapiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'VoyBus API',
    version: '0.1.0',
    description:
      'API REST de VoyBus. Convenciones: errores como `{ error: { code, message, details } }`, ' +
      'listas como `{ items, total, page, pageSize }`, conflictos con 409 y `force=true`, ' +
      'fechas en UTC con ISO 8601. La interfaz es solo en español (C28).',
  },
  servers: [{ url: '/api/v1' }],
  tags: [
    { name: 'Salud', description: 'Estado del servicio' },
    { name: 'ACC', description: 'Acceso y cuentas (Fase 2)' },
    { name: 'RED', description: 'Red de transporte (Fase 3)' },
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
  },
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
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
    },
  },
};
