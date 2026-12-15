# VoyBus · Backend

API REST y tiempo real de VoyBus (app móvil de transporte público — curso Desarrollo de Soluciones Móviles, UCN, 2026-20).

Stack: Node.js LTS (≥ 22.12) · Express 4 · Sequelize 6 · SQLite en desarrollo (PostgreSQL 17 en producción: `DB_DIALECT=postgres` + `DATABASE_URL`) · Socket.IO · zod · helmet · winston · Luxon · Vitest + Supertest · ESLint + Prettier.

## Instalación y ejecución

```bash
cd Backend
npm install
cp .env.example .env   # completa JWT_SECRET, TOTP_ENCRYPTION_KEY y ADMIN_SEED_EMAIL
npm run migrate
npm run seed
npm run dev            # http://localhost:3000 — docs en http://localhost:3000/api/docs
```

Generar secretos válidos: `openssl rand -hex 32` (sirve tanto para `JWT_SECRET` como para `TOTP_ENCRYPTION_KEY`). `.env.example` los deja vacíos a propósito: el servidor no arranca hasta que los completes, y con `NODE_ENV=production` rechaza además los valores de ejemplo y las claves de un solo carácter repetido. En el despliegue hay que definir `NODE_ENV=production`; sin eso esa guarda no corre.

Además, en un despliegue: `ADMIN_SEED_PASSWORD` (en producción el seed la exige, no genera claves y solo siembra el admin; `SEED_DEMO_DATA=true` siembra también el catálogo de demostración), `TRUST_PROXY=1` si hay un proxy inverso delante (sin él, los límites por IP ven a todos los clientes como uno solo) y `UPLOADS_DIR` apuntando a un volumen persistente.

| Script                 | Qué hace                                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`          | Servidor con recarga automática (`node --watch`)                                                                          |
| `npm start`            | Servidor en modo normal                                                                                                   |
| `npm test`             | Suite de pruebas (Vitest + Supertest)                                                                                     |
| `npm run lint`         | ESLint + verificación de formato Prettier                                                                                 |
| `npm run migrate`      | Aplica las migraciones pendientes                                                                                         |
| `npm run migrate:undo` | Deshace la última migración                                                                                               |
| `npm run seed`         | Aplica los seeders pendientes y garantiza la fila por defecto                                                             |
| `npm run simulate`     | Mueve los vehículos en viaje por su recorrido y envía GPS (C44; requiere la API en `npm run dev` y `ADMIN_SEED_PASSWORD`) |

Correo en desarrollo (opcional, requiere Docker): `docker compose up -d` levanta Mailpit — interfaz web en <http://localhost:8025>, SMTP en `localhost:1025`.

PostgreSQL en local (opcional): `docker compose --profile postgres up -d postgres`; ver «Base de datos».

## Estructura

```
src/
├── config/        env.js (zod, falla rápido) · zod.js (mensajes en español) · constants.js · logger.js (winston)
├── db/            connection.js · migrator.js (umzug) · enums.js · models/ (25) · migrations/ · seeders/
├── middlewares/   requestId · requestLogger · validate (zod) · auth (JWT) · notFound · errorHandler
├── modules/       acc (Fase 2) · red (Fase 3) · gps (Fase 4) · via (Fase 5) · veh (Fase 6) · adm (Fase 7) · ntf (Fase 8)
├── shared/        errors.js · pagination.js · force.js · time.js (Luxon) · password.js · jwt.js · crypto.js (AES-256-GCM) · totp.js · mailer.js · sms.js · rateLimit.js · geo.js (Haversine y punto–tramo) · params.js (ids de la URL) · plate.js (patente) · settings.js (parámetros de operación) · uploads.js
├── realtime/      Socket.IO: index.js (salas line:{id} · trip:{id} · admin y vehicle:position) · socketAuth.js (JWT del handshake)
├── jobs/          tareas programadas (node-cron): cierre en el terminal (C55), turno no realizado (C64), recordatorio de turno (C83), ubicación perdida (C85), turno sin iniciar (NTF-03), retención de avisos (C82) y purga de cuentas sin verificar, tokens de push y sesiones de invitado
├── routing/       RoutingProvider con OpenRouteService (C35): provider.js
├── docs/          openapi.js (esquema OpenAPI base)
├── app.js         aplicación Express (sin listen, para las pruebas)
└── server.js      servidor HTTP + Socket.IO + apagado ordenado
scripts/           migrate.js · seed.js · simulate.js
tests/             suite Vitest (529 pruebas)
uploads/           fotos de perfil e incidencias en <carpeta>/<idDueño>/<nombre aleatorio>.jpg (fases 2 y 6; carpeta configurable con UPLOADS_DIR)
data/              archivo SQLite (ignorado por git, se crea solo)
```

## Convenciones

- **Rutas** bajo `/api/v1` (administración bajo `/api/v1/admin`, rol ADMIN). Cuerpos JSON validados con zod.
- **Errores**: `{ error: { code, message, details } }`. Códigos en inglés, mensajes en español (la app es solo en español, C28); los mensajes por defecto de zod también, con `z.locales.es()` (`src/config/zod.js`), y los de cada esquema tienen prioridad.
- **Ids en la URL**: solo dígitos que quepan en un entero seguro (`parseId`, `src/shared/params.js`); cualquier otro valor (`abc`, `1.5`, `-1`) responde `400 VALIDATION_ERROR`. Antes `Number.parseInt('abc')` daba `NaN` y la consulta reventaba con un 500 en 46 rutas.
- **Listas**: `{ items, total, page, pageSize }`; 20 registros por página por defecto (C32), tope de 100.
- **Conflictos**: una acción que afecta registros existentes responde `409` con la lista de afectados en `details.affected` y se confirma reenviándola con `?force=true`. Solo el texto `true` confirma: `?force=false` (o cualquier otro valor) se trata como ausente.
- **Fechas**: la BD y la API usan UTC en ISO 8601. Los horarios de negocio (recorridos y turnos) se interpretan en `America/Santiago` con Luxon, incluido el cambio de horario (`src/shared/time.js`).
- **Tiempo real**: el conductor envía posiciones por REST en lotes (`POST /driver/trips/:id/locations`, Fase 4); el servidor difunde por Socket.IO a las salas `line:{id}`, `trip:{id}` y `admin`.
- **Contraseña (C09)**: 8 a 15 caracteres ASCII imprimibles, sin espacios, con mayúscula, minúscula, número y símbolo. Los 32 símbolos aceptados: `! " # $ % & ' ( ) * + , - . / : ; < = > ? @ [ \ ] ^ _ \` { | } ~`
- **Idioma del código**: tablas, columnas y código en inglés; mensajes de error, README y comentarios importantes en español.

## Parámetros

Los valores que el administrador ajusta en vivo viven en la tabla `operation_settings` (migración 001 + seeder con la fila por defecto):

| Parámetro                | Por defecto | Consulta |
| ------------------------ | ----------- | -------- |
| `tolerance_minutes`      | 5           | C62, C74 |
| `stale_location_seconds` | 30          | C04      |
| `lost_location_seconds`  | 120         | C04, C85 |
| `stop_pass_radius_m`     | 40          | C03, C51 |
| `min_request_distance_m` | 150         | C49      |

El resto de los parámetros vive en `src/config/constants.js`:

| Parámetro                               | Valor                                                            | Consulta             |
| --------------------------------------- | ---------------------------------------------------------------- | -------------------- |
| Sesión de usuario (JWT)                 | 7 días                                                           | C15                  |
| Sesión de invitado                      | 24 h sin actividad                                               | C06                  |
| Bloqueo por intentos fallidos           | 5 intentos → 15 min (contraseña, código 2FA y contraseña actual) | C13, C14, C18        |
| Intentos fallidos del código de vínculo | 20 respuestas de error por IP y 15 min; los aciertos no cuentan  | C45 (propuesta)      |
| Código de verificación (correo y SMS)   | 6 dígitos · 15 min · reenvío 60 s · 5 intentos                   | C10, C12             |
| Enlace de recuperación                  | 30 min, un solo uso                                              | C19                  |
| Código de recuperación por SMS          | 6 dígitos · 10 min · 5 intentos                                  | C20                  |
| Enlace de activación del conductor      | 72 h, un solo uso                                                | C07                  |
| 2FA (TOTP)                              | 6 dígitos · paso 30 s · tolerancia 1 paso                        | C13                  |
| Contraseña                              | 8–15 con mayúscula, minúscula, número y símbolo                  | C09                  |
| Foto de perfil                          | JPG/PNG · 2 MB · 512 × 512 px                                    | C22                  |
| Foto de incidencia                      | JPG/PNG · 5 MB · 1600 px de lado mayor                           | C61                  |
| Ruta de las fotos subidas               | `<carpeta>/<idDueño>/<32 hex>.jpg`, solo con sesión              | C22, C61 (propuesta) |
| Alias                                   | 1–15 caracteres A–Z y 0–9                                        | C23                  |
| Envío de GPS del conductor (lado app)   | cada 5 s o 10 m, solo con viaje en curso                         | C05                  |
| Precisión mínima del GPS                | se descartan lecturas peores que 50 m                            | C03                  |
| Hora de las lecturas del GPS            | se descartan las fechadas más de 60 s por delante del servidor   | C54, C85 (propuesta) |
| Ocultar vehículo al pasajero            | 10 min sin datos                                                 | C43                  |
| Desvío de ruta                          | más de 100 m durante 60 s                                        | C78                  |
| Inicio anticipado                       | turno 30 min · viaje 15 min                                      | C53                  |
| Recordatorio de turno                   | 30 min antes                                                     | C83                  |
| Turno no realizado                      | 1 h después de su término                                        | C64                  |
| Cierre automático en el terminal        | 15 min tras llegar al último paradero                            | C55                  |
| Plazo para justificar atrasos           | 24 h tras el término del turno                                   | C63                  |
| Nuevo episodio de pérdida de GPS        | tras 60 s de señal estable                                       | C84                  |
| Retención de avisos                     | 90 días                                                          | C82                  |
| Paginación del historial                | 20 registros por página                                          | C32                  |
| Paraderos por recorrido                 | 2 a 50, sin repetir                                              | C68                  |
| Costo de bcrypt                         | 12                                                               | Convenciones         |

> Nota: la tabla «Parámetros» original incluía la cercanía pasajero–vehículo (200 m, C46). El CEO **rechazó** esa validación el 13-10-2026, así que ese parámetro no existe ni aquí ni en `operation_settings`.

## Ciclos de vida

Contenido de las cinco tablas que el documento de decisiones referencia como diagrama incrustado. El CEO confirmó su contenido el 17-10-2026: **donde algo de aquí choque con el documento de decisiones, gana esta sección**. Los estados finales no tienen salida y cada cierre guarda su motivo en `close_reason`, `end_reason` o `cancel_reason`. Los nombres en inglés son los de la sección 5 de los diagramas.

### Solicitud de parada (`stop_requests`)

ENVIADA `SENT` → PRÓXIMA `NEXT` → CERRADA `CLOSED` (final).

| Transición                  | Cuándo                                                                    | close_reason                       |
| --------------------------- | ------------------------------------------------------------------------- | ---------------------------------- |
| nace en ENVIADA             | el destino todavía no es el siguiente paradero                            |                                    |
| nace en PRÓXIMA             | el destino ya es el siguiente paradero (C52)                              |                                    |
| ENVIADA → PRÓXIMA           | el destino pasa a ser el siguiente paradero                               |                                    |
| PRÓXIMA → CERRADA           | el vehículo supera el paradero                                            | `STOP_PASSED`                      |
| ENVIADA o PRÓXIMA → CERRADA | el vehículo alcanza un paradero posterior sin haber registrado el destino | `UNREGISTERED_PASS`                |
| ENVIADA o PRÓXIMA → CERRADA | el pasajero se desvincula                                                 | `UNLINKED`                         |
| ENVIADA o PRÓXIMA → CERRADA | el viaje finaliza o el admin lo cancela                                   | `TRIP_FINISHED` o `TRIP_CANCELLED` |
| solo ENVIADA → CERRADA      | el pasajero la cancela (C48)                                              | `CANCELLED_BY_PASSENGER`           |

El diagrama dibuja los cierres directos desde ENVIADA; también valen desde PRÓXIMA, porque si no la solicitud quedaría abierta para siempre. No existe un estado «atendida»: pasar cerca de un paradero no demuestra que el vehículo se detuvo (VIA-03). El paso a PRÓXIMA y el cierre por paradero superado ocurren al procesar cada lote de GPS (diagrama 2.2).

### Paso por paradero (`trip_stops.pass_status`)

PENDIENTE `PENDING`, SUPERADO `PASSED` o SIN REGISTRO `UNREGISTERED`.

| Transición                      | Cuándo                                                                   | Qué se guarda                 |
| ------------------------------- | ------------------------------------------------------------------------ | ----------------------------- |
| PENDIENTE → SUPERADO (final)    | el GPS pasa a menos de 40 m del paradero, respetando el orden (C03, C51) | `passed_at`                   |
| PENDIENTE → SIN REGISTRO        | el vehículo alcanza un paradero posterior sin haber registrado este      | queda para revisión del admin |
| SIN REGISTRO → revisado (final) | el admin lo revisa                                                       | `reviewed_by` y `reviewed_at` |

El diagrama dibuja REVISADO como un cuarto estado, pero `pass_status` tiene solo tres valores: un paso revisado sigue en `UNREGISTERED` con `reviewed_at` lleno, porque un paso sin registro nunca cuenta como superado. Los paraderos que quedan PENDIENTE al terminar el viaje no se marcan superados (supuesto conservador).

### Viaje (`trips`)

PROGRAMADO `SCHEDULED` → EN CURSO `IN_PROGRESS` → FINALIZADO `FINISHED` (final), o CANCELADO `CANCELLED` (final).

| Transición                        | Cuándo                                                                                                       | Motivo                          |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------- |
| PROGRAMADO → EN CURSO             | el conductor lo inicia: con el turno ya iniciado, en el orden asignado y desde 15 min antes de su hora (C53) |                                 |
| EN CURSO → FINALIZADO             | el conductor lo finaliza al llegar al terminal                                                               | `end_reason = TERMINAL_REACHED` |
| EN CURSO → FINALIZADO             | el conductor lo finaliza antes del último paradero, indicando un motivo (C55)                                | `EARLY_FINISH`                  |
| EN CURSO → FINALIZADO             | el vehículo queda fuera de servicio y la app obliga a finalizarlo (C60)                                      | `VEHICLE_OUT_OF_SERVICE`        |
| EN CURSO → FINALIZADO             | el servidor lo cierra 15 min después de llegar al terminal (C55)                                             | `AUTO_CLOSED`                   |
| PROGRAMADO o EN CURSO → CANCELADO | el admin lo cancela                                                                                          | `cancel_reason = ADMIN`         |
| PROGRAMADO → CANCELADO            | se cierra el turno con el viaje sin iniciar (C64)                                                            | `NOT_PERFORMED`                 |
| PROGRAMADO → CANCELADO            | una desactivación con `force=true` lo cancela (C66, C71)                                                     | `FORCED_DEACTIVATION`           |

Solo el admin cancela viajes (C55). Al finalizar o cancelarse un viaje, sus vinculaciones y solicitudes abiertas se cierran con el motivo correspondiente (`TRIP_FINISHED` o `TRIP_CANCELLED`), y si fue un término anticipado o una cancelación, los pasajeros con solicitud reciben aviso (fase 8).

### Turno (`shifts`)

PROGRAMADO `SCHEDULED` → EN CURSO `IN_PROGRESS` → FINALIZADO `FINISHED` (final); CANCELADO `CANCELLED` y NO REALIZADO `NOT_PERFORMED` también son finales.

| Transición                | Cuándo                                                                                                                                       |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| PROGRAMADO → EN CURSO     | el conductor lo inicia, desde 30 min antes, registrando el estado del vehículo (C53)                                                         |
| EN CURSO → FINALIZADO     | el conductor lo finaliza; sus viajes sin iniciar quedan CANCELADOS con `NOT_PERFORMED` (C64)                                                 |
| PROGRAMADO → NO REALIZADO | nunca se inicia: 1 h después de su término previsto, por tarea programada (C64). Sus viajes quedan CANCELADOS con `NOT_PERFORMED` (supuesto) |
| PROGRAMADO → CANCELADO    | el admin lo cancela. Un turno EN CURSO no se cancela: solo se modifican sus viajes no iniciados (C75)                                        |

Al iniciar y al finalizar se guardan `start_delay_min` y `ended_early`, comparados con la tolerancia de `operation_settings` (C62).

### Incidencia (`incidents`)

ABIERTA `OPEN` → REVISADA `REVIEWED` → RESUELTA `RESOLVED` (final).

| Transición          | Cuándo                                                                                 |
| ------------------- | -------------------------------------------------------------------------------------- |
| nace en ABIERTA     | el conductor la reporta; el aviso va solo al admin (C61)                               |
| ABIERTA → REVISADA  | el admin la revisa y puede dejar una nota (`reviewed_by`, `reviewed_at`, `admin_note`) |
| REVISADA → RESUELTA | el admin la resuelve (`resolved_at`)                                                   |
| ABIERTA → RESUELTA  | el admin la resuelve sin revisión previa                                               |

Marcar el aviso como leído no cambia el estado de la incidencia (C73). El listado y el detalle del admin traen `reviewedBy` y `reviewerName` (nombre de quien la revisó o resolvió); `reviewIncident` y `resolveIncident` devuelven la incidencia ya con ese nombre. Los paraderos sin registro revisados traen también `reviewerName`.

## Base de datos

- **SQLite en desarrollo** (`data/voybus.sqlite`), modo WAL y claves foráneas activas — ambos verificados con pruebas (`tests/database.test.js`).
- El pool de Sequelize queda en **una conexión** para SQLite: los PRAGMA son por conexión y así aplican de forma determinista; SQLite tiene un solo escritor de todas formas (mitigación de R5). Por eso las transacciones se encolan (`runTransactionsOneAtATime`, `src/db/connection.js`) y corren de a una: sin la cola, 30 lotes de GPS simultáneos sobre un archivo SQLite dejaban 17 respuestas 500 (`SQLITE_BUSY`) y, con la base en memoria, el segundo `BEGIN` fallaba. Con la cola, 300 simultáneos responden 200. PostgreSQL no la usa.
- **PostgreSQL en producción** (RNF-08, RNF-15): `DB_DIALECT=postgres` + `DATABASE_URL`; los paquetes `pg` y `pg-hstore` ya están en las dependencias. En local: `docker compose --profile postgres up -d postgres`, `DATABASE_URL=postgres://voybus@localhost:5432/voybus`, y después `npm run migrate && npm run seed && npm run dev`. Verificado con PostgreSQL 17 el 24-10-2026: las 7 migraciones (también deshacerlas y rehacerlas), el seed (también el de producción, que solo crea el admin), el arranque del servidor con el cron y las suites de módulos. Un PostgreSQL gestionado suele exigir contraseña y SSL (`?sslmode=require` en la URL): eso no se probó. El 29-10-2026, con PostgreSQL 18.6, se repitió tras la revisión de seguridad (ver «Revisión de seguridad»): las 11 migraciones suben, se deshacen y se rehacen, el seed corre y las 11 suites del comando de abajo pasan (360 pruebas).
- **Pruebas sobre PostgreSQL**: con `TEST_DATABASE_URL` la suite usa PostgreSQL en vez de SQLite en memoria. Cada archivo recrea el esquema `public` de esa base, así que su nombre debe llevar «test» (si no, la suite se niega a correr). `database.test.js` y `migrations.test.js` son de SQLite por naturaleza (WAL, archivo) y se omiten:

```bash
docker compose --profile postgres up -d postgres
docker compose exec postgres createdb -U voybus voybus_test
TEST_DATABASE_URL=postgres://voybus@localhost:5432/voybus_test \
  npx vitest run --no-file-parallelism tests/{acc,adm,gps,models,ntf,params,realtime,red,seed,veh,via}.test.js
```

No hay CI: esa corrida se hace a mano.

- **Migraciones con umzug** (no sequelize-cli): sequelize-cli asume CommonJS y choca con `"type": "module"`; umzug corre módulos ES de forma nativa y da up/down programático para scripts y pruebas.
- `npm run seed` es idempotente: si la migración se deshizo y rehízo, restaura la fila por defecto de `operation_settings` aunque el seeder ya figure como ejecutado. El seeder `002-demo-data.js` crea el admin con `ADMIN_SEED_EMAIL` y, salvo en producción, el catálogo de desarrollo: 3 líneas con ida y vuelta y sus horarios, 10 paraderos, 10 vehículos, 3 conductores, turnos de hoy con un viaje en curso cada uno (C44) y un pasajero verificado (`pasajero@voybus.cl`). En desarrollo las claves iniciales salen de `ADMIN_SEED_PASSWORD` o se generan al azar y se muestran una vez en los logs. Con `NODE_ENV=production` el seed solo crea el admin: exige `ADMIN_SEED_PASSWORD` (falla sin ella y nunca genera ni registra una clave) y omite la demostración, porque trae conductores con la clave del admin y vehículos con códigos de vínculo previsibles (`VB-001`). `SEED_DEMO_DATA=true` la siembra igual (con un aviso en el log) y `false` la omite en desarrollo. Si ya corriste el seed sin la demostración y la quieres después, borra la fila `002-demo-data.js` de `sequelize_seeders` y repite `npm run seed`: cada bloque se salta si ya hay datos.
- **Modelo de datos (Fase 1)**: las 25 tablas del diagrama 7 en 6 migraciones por bloques (cuentas, red, operación, vínculo, avisos); enumeraciones compartidas en `src/db/enums.js`. Únicos simples y compuestos, CHECK (propietario único, day_of_week 0–6) e índices únicos parciales (vinculación activa, solicitud abierta, dedup) creados en las migraciones. La migración 007 agrega `verification_tokens.created_at` (necesario para el reenvío a los 60 s, C10/C12; no estaba en el diagrama 7). Las migraciones de la revisión de seguridad: 008 `users.email_change_requested_at` (reloj de la espera en `PUT /me/email`), 009 `push_tokens.session_id` más índices por dueño, 010 `users.code_requested_at` (reloj de la espera entre correos y SMS de códigos y enlaces) y 011 `password_version` en `users` y `sessions`. Ninguna estaba en el diagrama 7. Al deshacerlas en SQLite usan `DROP COLUMN`, porque Sequelize recrea la tabla para quitar una columna y eso falla con las filas de `users` que otras tablas referencian.
- Ojo al escribir migraciones nuevas: en SQLite, agregar un CHECK con `addConstraint` reconstruye la tabla y **destruye los índices creados antes**; por eso en estas migraciones el CHECK siempre va primero y los índices después.
- Ojo al escribir seeders nuevos: umzug los carga con `import()` dinámico y, bajo Vitest, ese módulo puede caer en un segundo grafo con **otra instancia de Sequelize** (otra base `:memory:` vacía). Por eso los seeders trabajan sobre el `context` que les pasa umzug (`queryInterface.sequelize`) definiendo los modelos con las funciones puras `defineX` de `src/db/models/`, nunca sobre el singleton de `models/index.js`.

## Seguridad

- `.env` está ignorado por git; `.env.example` documenta todas las variables sin valores reales.
- Sin secretos ni códigos en los logs: el request logger solo registra método, ruta, estado y duración, y oculta el `?token=` de los enlaces de correo. El código SMS nunca va en una respuesta HTTP; en desarrollo y pruebas el proveedor SMS simulado lo escribe en el log del servidor (convención del documento de decisiones). Con `NODE_ENV=production` no hay proveedor: el registro por teléfono, el reenvío por SMS y la recuperación por SMS responden 503 `SMS_NOT_CONFIGURED` antes de crear nada, y el código no llega a ningún log.
- helmet en toda la API (en `/api/docs` se desactiva solo la CSP, porque Swagger UI usa scripts en línea).
- `JWT_SECRET` mínimo 32 caracteres y `TOTP_ENCRYPTION_KEY` de 32 bytes en hex, validados al arrancar: si falta una variable obligatoria, el proceso termina de inmediato con el detalle.
- bcrypt con costo 12 (convenciones del documento); los secretos TOTP se cifran con AES-256-GCM antes de guardarse (`src/shared/crypto.js`).
- Mensajes genéricos en ingreso y recuperación: la API no revela si una cuenta existe. Tampoco lo delatan los tiempos ni el reenvío: el ingreso compara siempre una contraseña con bcrypt (con un hash falso si la cuenta no existe o no tiene contraseña), así que tarda lo mismo (medido: 185 ms con cuenta inexistente y 189 ms con contraseña mala; antes eran 3 y 189 ms); `resend-code` ya no devuelve `sent`; los correos y SMS de recuperación y reenvío se envían sin esperarlos; y una cuenta deshabilitada solo lo dice a quien acierta la contraseña. Los tokens de verificación y recuperación se guardan como SHA-256; el código SMS nunca se devuelve.
- Los tokens de Expo Push no se escriben en los logs ni viajan en las respuestas; el cuerpo de un aviso tampoco se registra al entregarlo.
- Las páginas de los enlaces de correo (`GET /auth/password/reset` y `GET /auth/activate`) sirven su JavaScript desde `/auth/token-form.js`: la CSP de helmet solo admite scripts del mismo origen, así que un `<script>` en línea queda bloqueado (comprobado en un navegador real).
- Bloqueo por intentos (C13, C14, C18): el intento se reserva antes de comparar la credencial, con una actualización condicional atómica, y el código 2FA cuenta para el mismo contador. Una ráfaga de 40 logins simultáneos compara 4 veces y el resto recibe 429. Con 2FA, acertar la contraseña devuelve su cupo pero no borra los fallos previos, así que no se puede alternar «entrar» y «probar códigos».
- Acceso con Google (C11): el token debe traer `email_verified` (sin él cualquiera podría registrarse con el correo de otra persona), una cuenta ya registrada solo entra con el mismo `sub` de Google, no basta con el correo, y una cuenta deshabilitada recibe 403 `ACCOUNT_DISABLED`, como con la contraseña. Antes entraba igual y recibía una sesión que `requireAuth` rechazaba después.
- El token intermedio del inicio de sesión con 2FA (`purpose: '2fa'`, sin `jti`) no es una sesión: la API y Socket.IO lo rechazan con 401 (`verifySessionToken`). Antes `requireAuth` buscaba una sesión con `jti` indefinido y respondía 500.
- Códigos de verificación y de recuperación por SMS (C10, C12, C20): el intento se reserva antes de comparar el código, con la misma actualización condicional atómica que el bloqueo por intentos, y el uso único se reclama con otra. Antes el contador se leía, se comparaba y se escribía después: una ráfaga de 30 códigos erróneos se comparaba entera con el contador en 1, y dos confirmaciones simultáneas del mismo código respondían ambas 200. Ahora la ráfaga compara 4 y agota los 5 intentos, y solo una confirmación gana.
- Socket.IO comprobaba la sesión solo al conectar, así que un socket abierto sobrevivía a cerrar sesión, a cambiar la contraseña y a deshabilitar la cuenta. Ahora el servidor cierra los sockets de esa sesión (`disconnectSession`) o de todas las del usuario (`disconnectUser`, desde `revokeAllSessions`), y el socket de un usuario se cierra solo cuando vence su sesión. El cierre llega como `io server disconnect`: el cliente de Socket.IO no se reconecta solo tras él, así que la app tiene que iniciar sesión de nuevo antes de volver a conectar.
- En producción el servidor rechaza el `JWT_SECRET` de ejemplo y las claves de un solo carácter repetido; `.env.example` va con ambos secretos vacíos.
- Límite de solicitudes por IP en `/auth` (100 por 15 min, ventana fija en memoria; `src/shared/rateLimit.js`). `POST /links` tiene un tope propio de 20 respuestas de error por IP y ventana (y otros 20 por sesión, para que una misma sesión usada desde muchas direcciones no reparta los intentos), porque el código de vínculo tiene 6 dígitos (C45): los aciertos devuelven su cupo, así que el uso normal no cuenta, y el cupo se toma antes de ejecutar la ruta, por lo que una ráfaga de 60 intentos simultáneos deja 20 respuestas 404 y 40 respuestas 429.
- La IP sale de `req.ip`. Detrás de un proxy inverso hay que definir `TRUST_PROXY` (saltos de proxy de confianza; 0 por defecto, que ignora `X-Forwarded-For`): sin eso todos los clientes comparten la IP del proxy y un solo atacante agotaría el cupo de todos. Un valor mayor que los proxies reales deja falsear la IP con `X-Forwarded-For` y esquivar los límites.
- El lote de GPS descarta las lecturas fechadas más de 60 s por delante del reloj del servidor (`discardedFuture`): una hora futura dejaba la última señal del viaje por delante del reloj, la posición dejaba de avanzar y el aviso de pérdida de GPS no salía (C85).
- Las fotos de perfil se validan por tipo real (magic bytes con sharp), se reescalan a 512×512 y se sirven sin metadatos (C22).
- Las fotos de perfil y de incidencias se guardan en `uploads/<carpeta>/<idDueño>/<32 hex>.jpg` (128 bits aleatorios en el nombre) y `/uploads` exige sesión: las ven su dueño y los administradores; para cualquier otro, invitados incluidos, la foto no existe (404). La carpeta del dueño decide el permiso, sin consultar la base, y cualquier ruta que no tenga esa forma exacta da 404 antes de llegar al servidor estático. La app envía la cabecera `Authorization: Bearer …` al mostrar la imagen (en React Native, `source={{ uri, headers }}`). Las respuestas llevan `Cache-Control: private, no-cache`. Reemplazar o quitar la foto de perfil borra el archivo anterior, y `/uploads` no lista carpetas. Antes el nombre era el id y bastaba recorrerlos para bajar todas.
- Dependencias: `npm audit` queda en 0 (revisado el 2026-10-24) con `body-parser` 1.20.9 (entra por el rango de `express` 4 y se fija en el lock), `multer` 2.5, `nodemailer` 10.2, `sqlite3` 6 (ya no arrastra `node-gyp` ni `tar` 6), `node-cron` 4, `zod` 4, `expo-server-sdk` 8 y `overrides.uuid` ^11.1.1. Sequelize 6 fija `uuid` 8 y ninguna versión de la línea 6 lo actualiza; el aviso afecta a `v3/v5/v6` con buffer y Sequelize solo usa `v1/v4`, así que el override es preventivo. No usar `npm audit fix --force`: propone bajar Sequelize a 3.30.0.
- Node mínimo 22.12: Node 20 llegó a fin de vida el 2026-04-30 y ya no recibe parches de seguridad, y `expo-server-sdk` 7 en adelante exige 22.12. Se probó con 22.12.0 (el mínimo) y con 24.
- Los sockets de invitado ya se cierran al vencer su sesión (ver «Revisión de seguridad»), y el servidor se apaga de forma ordenada, con código 1, ante una excepción o una promesa rechazada sin manejar.
- Los avisos de `tar` y `node-gyp` eran de instalación (descomprimir binarios y compilar), no del servidor en ejecución.

## Decisiones

Fuente de verdad: [../Docs/VoyBus · Decisiones de requerimientos para el backend.md](../Docs/VoyBus%20·%20Decisiones%20de%20requerimientos%20para%20el%20backend.md) y [../Docs/voybus-diagramas.md](../Docs/voybus-diagramas.md).

Resoluciones del CEO (13-10-2026) que rigen el backend:

| Consulta | Resolución                                                                                                                                                                                      |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C41      | Sin tiempo estimado de llegada en esta etapa. Se guardan geometría, distancia y duración del recorrido (C35).                                                                                   |
| C46      | Vinculación solo por QR o código manual + viaje en curso. Sin ubicación del pasajero; no existe el parámetro de 200 m.                                                                          |
| C48      | La solicitud se cancela solo mientras está ENVIADA; si ya pasó a PRÓXIMA, 409.                                                                                                                  |
| C59      | El conductor registra operativo / con observaciones / fuera de servicio (descripción ≥ 10 caracteres en los dos últimos). Solo el admin pone «en mantenimiento» y devuelve a operativo.         |
| C60      | Fuera de servicio con viaje en curso: el viaje se finaliza con motivo VEHICLE_OUT_OF_SERVICE, se avisa a los pasajeros y el admin reasigna o cancela los viajes pendientes del turno.           |
| C61      | La incidencia avisa de inmediato al admin (NEW_INCIDENT); el admin escala a los otros conductores del recorrido (`drivers_notified_at`) y a los pasajeros según C80 (`passengers_notified_at`). |
| C68      | Recorridos de ida y vuelta, sin circulares: `UNIQUE (line_id, direction)`, 2 a 50 paraderos sin repetir.                                                                                        |
| C79      | La ubicación del conductor se guarda solo con un viaje en curso.                                                                                                                                |

### Propuestas del equipo implementadas

El ayudante pidió documentarlas, fase a fase. Ninguna fue revisada una por una por el CEO.

**Fase 0 — bases** (constantes y valores por defecto):

- C04 — ubicación atrasada 30 s / perdida 120 s (`operation_settings`).
- C49 — distancia mínima para pedir parada 150 m (`operation_settings`).
- C51 — radio de paso por paradero 40 m y descarte de lecturas peores que 50 m (`operation_settings` + `constants.js`).
- C74 — tolerancia global de 5 min (`operation_settings`).
- C05 — envío de GPS cada 5 s o 10 m · C06 — invitado 24 h · C07 — activación 72 h · C10/C12 — código de 6 dígitos/15 min/60 s/5 intentos · C13 — TOTP 6/30 s/1 paso · C14/C18 — bloqueo 5 intentos/15 min · C15 — sesión 7 días · C19 — recuperación 30 min · C20 — SMS de recuperación 10 min · C22 — foto de perfil 2 MB/512 px · C23 — alias 1–15 · C32 — 20 por página · C43 — ocultar a los 10 min · C53 — inicio anticipado 30/15 min · C55 — cierre automático 15 min · C61 — foto de incidencia 5 MB/1600 px · C63 — justificación 24 h · C64 — turno no realizado 1 h · C78 — desvío 100 m/60 s · C82 — retención 90 días · C83 — recordatorio 30 min · C84 — episodio nuevo tras 60 s (todas en `constants.js`).

**Fase 1 — modelo de datos** (enumeraciones marcadas con \* en la sección 5 de los diagramas):

- `Platform` (ANDROID · IOS), `GeometryStatus` (PENDING · READY · FAILED), `TripEndReason` (TERMINAL_REACHED · EARLY_FINISH · VEHICLE_OUT_OF_SERVICE · AUTO_CLOSED), `TripCancelReason` (ADMIN · NOT_PERFORMED · FORCED_DEACTIVATION) y `TRIP_CANCELLED` en `LinkEndReason`, implementados en `src/db/enums.js`.
- `notifications.related_type` validado con la lista cerrada `trip · line · shift · vehicle · incident` (los cinco orígenes del diagrama).

**Fase 2 — acceso y cuentas**:

- C23 — nombre visible de 2 a 50 caracteres: letras con tildes, espacios, apóstrofo y guion (el documento propone el patrón del alias pero no el del nombre).
- Paso intermedio de 2FA (`pendingToken`) con vigencia de 5 minutos (`constants.js`).
- Límite de `/auth` por IP: 100 solicitudes por ventana de 15 minutos (`constants.js`).
- `verification_tokens.created_at` (migración 007): agregada para el reenvío a los 60 s; no estaba en el diagrama 7.

**Fase 3 — red de transporte**:

- C39 — radio por defecto de paraderos cercanos 500 m y largo mínimo de búsqueda 2 caracteres (`constants.js`).
- C44 — el seed crea turnos de hoy con un viaje en curso por conductor (3 en total), listos para el simulador de la Fase 4.

**Fase 4 — tiempo real y GPS**:

- C44 — `npm run simulate` mueve los vehículos en curso por la polilínea de paraderos de su recorrido y envía lotes con el login real de cada conductor.
- C05 — al reconectar, el estado actual se pide por REST (`GET /api/v1/lines/:id/live` para el mapa, `GET /api/v1/admin/live` para el monitoreo) porque los mapas no hacen polling.
- Tope de 100 posiciones por lote y aceptación de lecturas sin `accuracyM` (`constants.js` + validación zod).

**Fase 5 — vínculo y solicitud de parada**:

- C50 — la clave de idempotencia es el header `Idempotency-Key`, obligatoria en `POST /links/:id/stop-requests` (8–128 caracteres): la misma clave con el mismo destino devuelve la solicitud existente (200 `duplicated`), con otro destino responde 409 `IDEMPOTENCY_MISMATCH`. La columna `stop_requests.idempotency_key` es única pero opcional a nivel de datos (el flujo del diagrama 2.2 siempre la muestra).
- Ciclos de vida — el cierre `STOP_PASSED` aplica también desde ENVIADA (el diagrama lo dibuja solo desde PRÓXIMA): un mismo lote de GPS puede registrar el paso por varios paraderos y cerrar el destino sin que la solicitud haya sido PRÓXIMA antes; si no se cerrara desde ENVIADA, la solicitud quedaría abierta para siempre. Publicado como `request:status` a la sala del viaje.
- Ciclos de vida — la sala `trip:{id}` se restringe: entran el conductor de ese viaje, los admin y pasajeros/invitados con una vinculación activa en él (unión por `trip:subscribe` con ack; sin acceso no recibe los eventos).

**Fase 6 — conductor, turnos y vehículos**:

- C55 — `arrived_terminal_at` se fija cuando el GPS supera el último paradero del recorrido (la llegada solo la detecta el servidor); con ese dato el job cierra el viaje con `AUTO_CLOSED` 15 min después.
- C60 — «los viajes pendientes quedan bloqueados» se implementa como regla de negocio: `POST /driver/trips/:id/start` responde 409 `VEHICLE_NOT_OPERATIONAL` mientras el vehículo del turno no esté en un estado operativo, sin columna extra. El admin reasigna o cancela en la Fase 7.
- C62 — el atraso de inicio se guarda en minutos enteros (`Math.round` sobre la diferencia; negativo = adelanto) en `shifts.start_delay_min` y `trips.start_delay_min`; el término anticipado del turno (`ended_early`) compara contra la tolerancia global.

**Fase 7 — administración**:

- C07/C72 — conductor creado sin contraseña (`passwordHash: null`), con enlace de activación de 72 h que se envía **solo por correo**: el token no viaja en la respuesta HTTP (`activationSent: true`). RUT único validado en creación y edición.
- C07 (propuesta del equipo) — `POST /admin/drivers/:id/resend-activation` reenvía el enlace a un conductor que aún no tiene contraseña: invalida el anterior, vence a las 72 h y va solo por correo. Se agregó porque un conductor sin activar no puede usar la recuperación de contraseña (exige cuenta verificada). 409 si ya activó (`ALREADY_ACTIVATED`) o si la cuenta está deshabilitada.
- C13 — restablecer 2FA apaga el doble factor y limpia el secreto cifrado; la acción queda registrada en los logs del servidor (el modelo no incluye tabla de auditoría).
- C26/C71 — deshabilitar un conductor o un vehículo: con un **turno en curso** responde 409 `ACTIVE_SHIFT` y **no se confirma con `force`** (los viajes en curso siguen, C66); con turnos **programados** responde 409 `SHIFTS_IN_PROGRESS` con la lista y `force=true` los cancela (turno `CANCELLED`, viajes programados `CANCELLED` con `FORCED_DEACTIVATION`) y avisa a sus conductores. Deshabilitar una cuenta revoca todas sus sesiones. El chequeo de turnos, la cascada y el cambio de estado (cuenta o vehículo) ocurren en una sola transacción que bloquea primero las filas de los turnos (orden turno → conductor → vehículo); así un turno que pasa a «en curso» en ese instante no deja la cuenta o el vehículo deshabilitado con un turno activo. Límite conocido: un turno que se inserta en paralelo no lo frena ese bloqueo (`createShift` bloquea al conductor y al vehículo, no la fila de `User`).
- C59 — solo el administrador puede poner un vehículo en mantenimiento (`MAINTENANCE`) y devolverlo a operativo (`OPERATIONAL`) desde mantenimiento o fuera de servicio, registrando el cambio en `vehicle_status_changes` con `changed_by = admin.id`. `GET /admin/vehicles/:id/status-changes` lista el historial (fecha, responsable y motivo; ADM-02).
- C60/C75 — reasignar el vehículo de un turno (programado o en curso) valida que el nuevo vehículo esté habilitado, operativo y libre en ese horario; si el vehículo anterior estaba fuera de servicio, desbloquea los viajes pendientes y notifica al conductor (`ASSIGNMENT_CHANGED`).
- C61/C80 — escalamiento de incidencias por **recorrido** (la ruta del viaje de la incidencia, un sentido de la línea): `POST /admin/incidents/:id/notify-drivers` avisa solo a los otros conductores con viaje en curso en esa ruta; `POST /admin/incidents/:id/notify-passengers` avisa a los usuarios e invitados vinculados a viajes en curso de esa ruta y a los usuarios con la línea en favoritos (los favoritos son por línea).
- C65/C69 — borrado físico solo de registros nunca usados (sin viajes/recorridos asociados); de lo contrario 409 `IN_USE`. La edición de paraderos de un recorrido invalida su geometría guardada a `PENDING`. Un recorrido se desactiva y reactiva con `POST /admin/routes/:id/deactivate|reactivate` (con viajes programados, 409 `ROUTE_HAS_FUTURE_TRIPS` y `force=true`, como las líneas, C66); una línea desactivada se reactiva con `POST /admin/lines/:id/reactivate`.
- ADM-01/C35/C67 — un turno solo admite recorridos activos, de línea no desactivada (una línea suspendida sí admite turnos) y con trazado no fallido (`ROUTE_INACTIVE`, `LINE_INACTIVE`, `ROUTE_GEOMETRY_FAILED`).
- C74/C04 — el admin edita `tolerance_minutes`, `stale_location_seconds` y `lost_location_seconds` (`PUT /admin/operation-settings`); la ubicación perdida debe quedar después de la atrasada. La lectura de la fila, la validación y la escritura van en una transacción con bloqueo: dos `PUT` simultáneos no pueden dejar `lost_location_seconds` por debajo de `stale_location_seconds`.
- Patente — la patente (`licensePlate`) se normaliza antes de validar (mayúsculas y solo `A-Z0-9`, `src/shared/plate.js`) y el largo de 4 a 12 se mide sobre el valor normalizado: `----` y `ab-c` responden 400 al crear y al editar. La patente es única.
- Listado de líneas — `GET /lines` y `GET /admin/lines` traen en cada línea `routes: [{ id, direction, isActive, geometryStatus }]`, para elegir un recorrido sin pedir el detalle de cada línea.
- C78 — `GET /admin/metrics` (cumplimiento, puntualidad, viajes y vehículos activos, tiempo real frente al estimado, incidencias, paraderos sin registro y desvíos) acotado por fechas y línea. Detección de desvíos en el lote de GPS a más de 100 m de la polilínea del recorrido (`TripDeviation`).
- ADM-04 — `GET /admin/live/trips/:id`: conductor y turno, línea, recorrido y sentido, última ubicación con su hora, paraderos con solicitudes abiertas, estado del vehículo e incidencias.

**Fase 8 — avisos (NTF)**:

- C02/C29 — cada aviso se guarda siempre en `notifications` y se publica por Socket.IO (`notification:new`, sala personal `user:{id}` o `guest:{id}`); el push (Expo, `expo-server-sdk`) sale solo si hay token registrado y la preferencia del tipo no está en `false`. Las alertas de parada y los avisos de GPS y del vehículo (`STOP_NEXT`, `GPS_LOST`, `LOCATION_STALE`, `VEHICLE_STATUS_CHANGED`, `VEHICLE_OUT_OF_SERVICE`) no se desactivan y salen con prioridad alta (C57). `PUT /me/preferences` rechaza esos tipos y los de otro rol; `GET /me/preferences` devuelve `configurableTypes` y `lockedTypes`. El invitado no tiene preferencias en el servidor (C30): siempre recibe el push de su viaje.
- NTF-01 a NTF-03 — `GET /notifications` (paginado, `unread`, `type`; con `unread=true` el `total` sirve de contador), `POST /notifications/:id/read` (idempotente; no cambia la incidencia, el vehículo ni el turno, C73) y `DELETE /notifications/:id` (C82). `POST /push-tokens` y `DELETE /push-tokens/:token` registran y quitan el token del dispositivo; un token que Expo devuelve como `DeviceNotRegistered` se borra solo.
- NTF-01 — `POST /notifications/read-all` marca como leídas todas las no leídas del dueño (cuenta o invitado), conserva la fecha de las ya leídas y responde `{ updated }` con la cantidad; es idempotente (segunda llamada: `updated: 0`). `notification:new` trae siempre `readAt` (`null` si no está leído): sin ese campo el cliente descartaba los avisos en vivo.
- NTF-03 (admin) — el administrador recibe cuatro tipos de aviso: `NEW_INCIDENT` (`relatedType: incident`, `payload.incidentId`), `VEHICLE_OUT_OF_SERVICE` (`vehicle`), `LOCATION_STALE` (`trip`) y `SHIFT_NOT_STARTED` (`shift`). Solo `NEW_INCIDENT` y `SHIFT_NOT_STARTED` se pueden silenciar y la preferencia apaga únicamente el push: la bandeja y el socket siempre reciben el aviso. Un administrador solo ve los suyos.
- C81 — `STOP_NEXT` al pasajero o invitado cuando su solicitud nace PRÓXIMA (C52) o pasa de ENVIADA a PRÓXIMA en el lote de GPS; una vez por solicitud (`STOP_NEXT:{solicitud}`).
- C55/C60 — `TRIP_ENDED_EARLY` a los pasajeros con solicitud abierta cuando el viaje se finaliza antes del último paradero o el vehículo queda fuera de servicio, y `TRIP_CANCELLED` cuando el admin cancela un viaje en curso. Llegar al terminal, el cierre automático y desvincularse no avisan.
- C67/C81/C86 — `FAVORITE_LINE_SUSPENDED` y `FAVORITE_LINE_REACTIVATED` a los usuarios activos con la línea en favoritos. Cada suspensión es un evento nuevo (la clave lleva la marca de tiempo). Reactivar una línea desactivada no avisa: estaba oculta.
- NTF-02 — `VEHICLE_STATUS_CHANGED` a los conductores con un turno programado o en curso en el vehículo cuando el admin cambia su estado. Los avisos `ASSIGNMENT_CHANGED` indican qué cambió (`payload.changes` con `field`, `from`, `to`: conductor, vehículo, horario, recorrido, hora de inicio u orden) y el conductor que pierde un turno también se entera. Si una edición no cambia nada, no hay aviso.
- C83 — `SHIFT_UPCOMING` 30 min antes del inicio, una vez por turno (`SHIFT_UPCOMING:{turno}`).
- C84/C85/C86 — a los `lost_location_seconds` (120 s) sin datos se avisa al conductor (`GPS_LOST`) y a los administradores (`LOCATION_STALE`, redactado como problema de actualización, sin asumir incumplimiento, NTF-03). Un aviso por episodio, identificado por la última posición conocida (`GPS_LOST:{viaje}:{episodio}`).
- NTF-03 — `SHIFT_NOT_STARTED` al admin cuando un turno no se inició pasada la tolerancia (`tolerance_minutes`), mientras siga dentro de su horario.
- C82 — tarea diaria (03:00, `America/Santiago`) que borra los avisos de más de 90 días.

### Revisión de seguridad (auditoría del 28-10-2026)

Una auditoría del commit `7d83415` dejó 29 hallazgos confirmados (1 alto, 7 medios y 21 bajos; ninguno de ejecución de código ni de lectura de datos de otros usuarios) y se corrigieron todos, cada uno con una prueba que falla con el código anterior. Los topes y plazos son propuestas del equipo, no del CEO, y viven en `src/config/constants.js`.

- **Lecturas públicas de la red** (`GET /lines`, `/stops`): `Route` y `Trip` ya no traen su geometría por defecto (scope `withGeometry` para quien la serializa o la usa: el detalle de la línea, `startTrip`, el seguimiento de desvíos y la administración de la red), los horarios y paraderos de una línea se cargan en consultas aparte y la posición en vivo filtra por línea en SQL. Antes cada petición a `GET /lines` bloqueaba el event loop 1,4 a 1,7 s con la geometría repetida por cada horario por paradero. Las cuatro rutas tienen un límite de 600 solicitudes por IP y ventana (`NETWORK_RATE_LIMIT`).
- **Socket.IO** (`src/realtime/`): cada evento recibe un payload objeto y un `ack` siempre función, y un error se registra y responde `{ ok: false }` en vez de tumbar el proceso (un payload `null` lo mataba). Cada socket tiene a lo más 20 salas de línea (solo líneas que existen, con caché) y 5 de viaje, un cubo de eventos de suscripción (ráfaga de 20, recarga de 5 por segundo; con el cubo vacío responde `RATE_LIMITED` y tras 50 rechazos se corta la conexión) y una autorización de viaje en vuelo a la vez (`SOCKET_LIMITS`). Desvincularse o dejar de ser el conductor del turno saca los sockets de la sala del viaje, el socket de invitado vence con su sesión (la ventana de la BD se desliza con la actividad, el JWT no) y el handshake revalida la sesión ya unido a las salas.
- **Registro sin verificar**: un registro nuevo sobre una cuenta de pasajero sin verificar reemplaza nombre y contraseña y anula los códigos anteriores (esperando 60 s entre registros del mismo correo o teléfono), y las cuentas sin verificar se purgan a las 48 h (tarea de las 03:05). El contrato de `/auth/verify` no cambia.
- **Cambio de correo**: la contraseña cuenta en el bloqueo del ingreso, una solicitud cada 60 s por cuenta (reclamada con una actualización condicional) y a lo más 3 códigos al día a una misma dirección; el código se agota a los 5 intentos.
- **Tokens de push**: cada dueño conserva sus 10 más recientes, `POST /push-tokens` tiene límite por IP, cerrar sesión borra los tokens de esa sesión, y cambiar la contraseña, restablecerla o deshabilitar la cuenta borra todos los del usuario. Una cuenta deshabilitada no recibe push. Una tarea diaria (03:10) purga los tokens que no se registran desde hace 90 días.
- **Eliminar la cuenta propia**: `DELETE /me` (solo pasajero) borra en una transacción la cuenta con sus vinculaciones, solicitudes de parada, avisos, favoritos, preferencias, tokens, códigos y sesiones, y después la foto. Pide `password` (EMAIL y PHONE) o un `idToken` reciente de la misma cuenta (GOOGLE), y `code` si tiene 2FA; contraseña y código cuentan en el bloqueo del ingreso, y con 2FA la contraseña correcta no limpia el contador hasta que pasa el código. Una vinculación activa se cierra como desvinculación (el conductor recibe `request:status` CLOSED) y se cierran los sockets del usuario.
- **Sesiones de invitado**: una tarea diaria (03:15) borra las vencidas hace más de `GUEST_RETENTION_DAYS` (30) con sus vinculaciones, solicitudes, avisos y tokens. Esas solicitudes dejan de contar en las estadísticas del panel.
- **Solicitudes de parada**: a lo más 50 filas por vinculación (`MAX_STOP_REQUESTS_PER_LINKAGE`, una por paradero del recorrido), `GET /links/:id` devuelve las más recientes y crear o cancelar tiene un límite de 60 por sesión (no por IP).
- **2FA**: `POST /auth/google` con una cuenta que tiene 2FA devuelve `{ twoFactorRequired, pendingToken }` y el ingreso termina en `POST /auth/2fa`. Confirmar y desactivar el factor cuentan en el bloqueo del ingreso. **Cambio de contrato:** `POST /auth/2fa/enable` exige `password` (o `idToken` de Google si la cuenta no tiene contraseña) en el cuerpo, y un invitado recibe 403 en las tres rutas.
- **Enlaces y códigos**: los enlaces de recuperación y activación se reclaman con una actualización condicional (solo una solicitud los consume, aunque lleguen juntas) y un enlace de recuperación pendiente muere al cambiar la contraseña o el correo, al restablecer el 2FA o al deshabilitar la cuenta. La espera de 60 s entre correos de olvido de contraseña, reenvío de verificación y recuperación por teléfono es un reloj reclamable por cuenta; dentro de la espera el olvido de contraseña responde igual y no envía ni invalida el enlace anterior.
- **Sesiones**: cada cambio de contraseña sube `password_version` y la sesión guarda la versión con la que se autenticó, así que un ingreso que ya había comprobado la contraseña antes del cambio recibe una sesión que la API y Socket.IO rechazan.
- **Registros**: el 404 solo escribe la ruta (no la consulta, que puede llevar un token) y `PUBLIC_BASE_URL` pierde las barras finales al validar, que era lo que hacía que los enlaces de correo salieran como `//api/v1/...`.
- **GPS, turnos y vínculo**: la posición del viaje avanza con un `UPDATE` condicional (lo ignora si la lectura es más vieja), un lote atrasado corrige a `PASSED` los paraderos `UNREGISTERED` que el admin no revisó, y las transiciones de turno y viaje son `UPDATE` condicionales: iniciar un viaje y cerrar el turno a la vez deja una sola de las dos (antes ambas daban 200). `createLinkage` elige el viaje en curso más reciente de un turno en curso. Un código de vínculo desconocido y el de un vehículo sin viaje responden igual (404 `LINK_CODE_NOT_FOUND`), y los intentos fallidos cuentan también por sesión.

## Supuestos

Decisiones que no están en los documentos (opción conservadora; se pueden ajustar):

- Archivo SQLite en `data/voybus.sqlite`, configurable con `DB_STORAGE`.
- Límite del cuerpo JSON: 1 MB por defecto (`BODY_LIMIT`); las fotos viajarán como `multipart` en fases 2 y 6.
- `pageSize` máximo de 100 en las listas paginadas (los documentos solo fijan el valor por defecto de 20).
- Documentación OpenAPI como objeto estático en `src/docs/openapi.js` (sin swagger-jsdoc): mismo resultado, sin generación por comentarios.
- `vitest` fijado en ^4: npm 10.8.2 (la versión del entorno) falla resolviendo las dependencias pares de vitest 5 (`edgesOut` de arborist).
- `ADMIN_SEED_EMAIL` de `.env.example` es un marcador; el correo real del CEO va solo en el `.env` local (el seeder lo usa en la Fase 3).
- Fase 1 — `vehicle_status_changes.reason` es opcional a nivel de datos: la obligatoriedad y el mínimo de 10 caracteres (C58) se validarán en la API según el rol (C59), para no forzar textos inventados en acciones del admin.
- Fase 1 — `linkages.end_reason` y `stop_requests.close_reason` quedan en null hasta que se cierran; `notifications.dedup_key` y `stop_requests.idempotency_key` son únicos pero opcionales (en SQL los nulos no colisionan, así que los avisos sin dedup y las solicitudes sin clave pueden repetirse).
- Fase 1 — `users.status` arranca en ACTIVE; la verificación de correo/teléfono va aparte en `verified_at` (null = sin verificar).
- Fase 1 — todas las claves foráneas usan `ON DELETE RESTRICT`, porque nada se borra físicamente (diagrama 7); las tablas de favoritos se crean en la migración de red (003) porque referencian `lines` y `stops`: las migraciones siguen el orden topológico de las claves foráneas, no el de los módulos del código.
- Fase 2 — cambiar la contraseña revoca **todas** las sesiones, incluida la actual (lectura literal del parámetro de C15/C16: «se revoca al cambiar la contraseña»); hay que iniciar sesión de nuevo.
- Fase 2 — desactivar el 2FA exige un código TOTP válido; quien pierda el autenticador depende del restablecimiento del admin (C13, en la Fase de administración).
- Fase 2 — sin `GOOGLE_CLIENT_ID`, el acceso con Google responde 503 (`GOOGLE_NOT_CONFIGURED`); el código de verificación se invalida al agotar los 5 intentos (hay que pedir uno nuevo, C10/C12).
- Fase 2 — las fotos de perfil se servían sin autenticación en `/uploads`; desde la revisión exigen sesión y solo las ven su dueño y los administradores (ver «Seguridad»); la ventana de la sesión de invitado se desliza con cada solicitud autenticada (24 h sin actividad, C06), pero el JWT de invitado vence a las 24 h de crearse aunque haya actividad: la ventana solo acorta la sesión, y pasado ese día la app crea otra sesión de invitado.
- Fase 3 — el listado de líneas muestra las ACTIVE y las SUSPENDED (esta última con su motivo, según RED-01: «las suspendidas se muestran con un aviso») y oculta las INACTIVE; suspender una línea INACTIVE responde 409.
- Fase 3 — los horarios de un recorrido se entregan ordenados por dayOfWeek (0 a 6) y las horas en formato `HH:MM`.
- Fase 3 — la geometría de los recorridos sembrados ya viene calculada (`READY`) desde `src/db/seeders/data/route-geometry.json`; para recalcularla se usa `POST /api/v1/admin/routes/:id/recalculate` con `ORS_API_KEY` (contra `https://api.heigit.org/openrouteservice`; sin clave responde 503 y el estado no cambia).
- Fase 3 — contraseñas del seed: los documentos no dicen cómo entra el admin por primera vez; con `ADMIN_SEED_PASSWORD` definida esa es la clave del admin y de los conductores de prueba, y si no se define, el seed genera una aleatoria y la muestra una vez en los logs (solo fuera de producción: allí es obligatoria).
- Fase 4 — la sala `trip:{id}` se restringió en la Fase 5: solo entran el conductor de ese viaje, los admin y pasajeros/invitados con una vinculación activa en él.
- Fase 4 — el límite de 30 s entre lecturas consecutivas del cálculo de paso (C51) reutiliza `stale_location_seconds`: son la misma noción de «señal atrasada».
- Fase 4 — ocultación de vehículos según C43: entre 30 s y 10 min sin datos el vehículo se muestra a pasajeros e invitados «en gris» (`stale: true`) con la hora de su última señal; a los 10 min (`HIDE_VEHICLE_AFTER_SECONDS = 600`, constante de `constants.js`) se oculta. El admin lo sigue viendo marcado `signalLost: true` desde los 120 s (`lost_location_seconds`) — ese umbral de marcado es decisión nuestra; los 120 s solo sirven, según el CEO, para los avisos de GPS perdido (C04, C85, fase 8).
- Fase 4 — el radio de paso se mide con distancia punto–tramo en proyección equirectangular local (exacta a escala de ciudad), y solo en tramos separados por 30 s o menos (C51).
- Fase 4 — si un viaje en curso no tiene copia de paraderos (por ejemplo datos creados a mano), el primer lote la copia desde el recorrido; el inicio formal de viaje (Fase 6) hará lo mismo.
- Fase 4 — un lote cuya lectura más nueva es anterior a la última posición guardada actualiza paraderos pero no retrocede la última posición del viaje (los lotes pueden llegar desordenados desde la app en segundo plano).
- Fase 4 — corrección del almacenamiento de umzug: seeders y migraciones usan tablas separadas (`sequelize_seeders` con su propio modelo); antes compartían modelo por nombre (`SequelizeMeta`) y el seeder `001-operation-settings.js` se saltaba al coincidir su nombre con la migración 001, dejando la tabla `operation_settings` vacía.
- Fase 5 — `stop:requested` y `request:status` se publican a la sala del viaje `trip:{id}`; el conductor verá las alertas de parada conectándose a esa sala (VEH-02 se implementa en la Fase 6).
- Fase 5 — `advanceStopRequests` corre dentro de la misma transacción del lote de GPS y solo publica los eventos después del commit, para que la sala nunca reciba un cierre que luego se revierta.
- Fase 6 — no se puede iniciar un turno con el vehículo fuera de servicio (la app debe ofrecer avisar al admin); tampoco durante el turno el conductor puede volver a operativo: eso es del admin (C59), así que sus opciones mid-turno son «con observaciones» y «fuera de servicio». La regla vale en las dos puertas (iniciar el turno y durante él, `assertDriverMaySet`): un vehículo en mantenimiento o fuera de servicio no lo deja operativo el conductor. Pasar a «fuera de servicio» siempre se permite, para que repetir el aviso no falle.
- Fase 6 — finalizar el turno con un viaje en curso responde 409: primero hay que finalizar el viaje (los documentos dicen que el turno en curso solo se cierra cuando sus viajes ya cerraron).
- Fase 6 — TERMINAL_REACHED cuando el último paradero del recorrido está PASSED (aunque queden pendientes intermedios, que pasan a «sin registro» por el GPS); si el último está UNREGISTERED y hay motivo, queda EARLY_FINISH.
- Fase 6 — la justificación (C63) se puede editar hasta 24 h después del término real del turno (`actual_end`) o del previsto si nunca se inició; texto de 1 a 2000 caracteres.
- Fase 6 — reportar una incidencia exige un turno en curso: el vehículo es el del turno y se asocia el viaje en curso si existe (los documentos no definen el momento exacto del reporte).
- Fase 6 — los avisos a pasajeros con solicitud por término anticipado o cancelación quedan para la Fase 8 (ciclo de vida); ahora se cierran vínculos y solicitudes con `TRIP_FINISHED`/`TRIP_CANCELLED` y se publica `request:status`. Al admin sí se le avisa ya (fila en `notifications`): `NEW_INCIDENT` (C61) y `VEHICLE_OUT_OF_SERVICE` (C60).
- Fase 7 — Un administrador no puede deshabilitar su propia cuenta (protección de consistencia).
- Fase 7 — El restablecimiento de 2FA «queda registrado» en los logs estructurados con winston (sin tabla de auditoría en el modelo relacional).
- Fase 7 — C71 dice «viaje en curso»; como un turno EN CURSO no se cancela (C75), cualquier turno en curso bloquea la deshabilitación aunque entre viajes no haya uno iniciado.
- Fase 7 — «Mismo recorrido» (C61, C80) se lee como la misma ruta (un sentido de la línea), no toda la línea; el cambio a la línea completa es una sola condición en `incidents.service.js`.
- Fase 7 — La detección de desvíos (C78) compara la lectura más reciente del lote contra los tramos de la polilínea (`LineString`) del viaje (`Trip.routeGeometry` o `Route.geometry`); si el viaje o recorrido no tiene geometría, no se evalúa desvío.
- Fase 7 — Rangos al editar `operation_settings` (propuesta; los documentos fijan los valores por defecto, no los límites): tolerancia 0–60 min, ubicación atrasada 5–300 s y perdida 10–600 s (`SETTINGS_LIMITS` en `constants.js`). `stop_pass_radius_m` y `min_request_distance_m` quedan de solo lectura.
- Fase 7 — `completionRate` = viajes finalizados / (finalizados + cancelados): los programados y en curso aún no cuentan. `onTimeRate` y el atraso promedio salen de los viajes iniciados, comparados con la tolerancia vigente. `from` y `to` de las métricas acotan por la hora programada de inicio.
- Fase 7 — El monitoreo de un vehículo (`/admin/live/trips/:id`) solo atiende viajes en curso (409 `TRIP_NOT_IN_PROGRESS` en otro caso); sus incidencias son las del viaje y las no resueltas del vehículo.
- Fase 8 — La regla «un episodio nuevo cuenta tras 60 s de señal estable» (C84) se aproxima sin columnas nuevas: tras un aviso, un episodio nuevo solo se avisa si la última posición del viaje es al menos 60 s posterior a ese aviso. El modelo guarda una sola posición por viaje (doc 7), así que no se puede comprobar que la señal fuera continua.
- Fase 8 — El tipo del aviso de ubicación perdida es `GPS_LOST` para el conductor y `LOCATION_STALE` para los administradores (el documento nombra ambos tipos pero no los asigna).
- Fase 8 — Los avisos a administradores van solo a cuentas activas; el push no consulta recibos de Expo (solo los errores inmediatos del envío).
- Fase 8 — Preferencias por tipo (C29): un mapa `tipo → boolean` en `preferences.notifications_by_type`; sin entrada, el aviso está activado. «Agrupado por rol» se resuelve porque cada rol solo puede configurar los tipos que recibe (`src/modules/ntf/preferences.js`).
- Fase 8 — En desarrollo, las tareas de aviso se ejecutan con el servidor: los viajes sembrados que el simulador (`npm run simulate`) no esté moviendo generan avisos de ubicación perdida a los 2 minutos.
- Fase 8 — No hay un endpoint de contador: `GET /notifications?unread=true` entrega el `total`. `POST /notifications/read-all` se agregó después, para la bandeja del administrador.
- Revisión — `reserveAttempt` (contador de intentos) y `reserveCodeAttempt` (códigos de verificación) no usan transacciones: una actualización condicional es atómica en SQLite y en PostgreSQL por sí sola y no depende de la cola de transacciones de SQLite.
- Revisión — `GET /stops?q=` normaliza el texto como la búsqueda global (minúsculas y sin tildes); los filtros `status` de `/admin/drivers` y `/admin/shifts` son enumeraciones (400 con un valor ajeno); las solicitudes de cada entrada del historial salen de la más antigua a la más reciente.
- Revisión — `GET /me/history` pagina primero las vinculaciones (con su viaje, recorrido y línea) y trae después las solicitudes de esas vinculaciones en una segunda consulta. Unirlas en una sola hacía que el `LIMIT` contara filas por solicitud: con `pageSize=2` y vinculaciones de 2 solicitudes cada página traía 1 entrada y el `total` no cuadraba. Las vinculaciones van de la más nueva a la más antigua, con el id como desempate.
- Revisión — el documento no dice qué sembrar en un despliegue. Propuesta nuestra: producción siembra solo el admin, con `ADMIN_SEED_PASSWORD` obligatoria, y la demostración queda para desarrollo y pruebas, o para un entorno de demostración que la pida con `SEED_DEMO_DATA=true`.
- Revisión — los documentos tampoco fijan un tope de intentos del código de vínculo ni una tolerancia de reloj para el GPS. Propuestas nuestras: 20 respuestas de error por IP y 15 min en `/links` (`LINK_RATE_LIMIT`) y 60 s de tolerancia (`GPS_CLOCK_SKEW_SECONDS`), ambas en `constants.js`. Una lectura descartada por su hora no es un error: el lote responde 200 con `discardedFuture`, como con la precisión, para que una hora mala no deje a la app reintentando el mismo lote.
- Revisión — las fotos las ven solo su dueño y los administradores (el usuario decidió el 24-10-2026 «solo con sesión»). Los documentos no muestran la foto de un usuario a otro; si la app llega a mostrar la del conductor al pasajero, hay que ampliar `requirePhotoAccess` (`src/middlewares/photoAccess.js`).
- Revisión — variables nuevas, todas opcionales: `SEED_DEMO_DATA`, `TRUST_PROXY` (0) y `UPLOADS_DIR` (`uploads`).

## Dudas abiertas

- El cierre `STOP_PASSED` desde ENVIADA (propuesta de la Fase 5, en «Propuestas del equipo implementadas») no fue revisado por el CEO: el diagrama lo dibuja solo desde PRÓXIMA, pero sin ese cierre una solicitud ENVIADA cuyo destino se supera quedaría abierta para siempre.
- El push en Android no funciona en Expo Go desde el SDK 53: hace falta un development build con credenciales FCM (C02). El backend se probó con un proveedor simulado; la entrega real a un dispositivo queda por verificar desde la app. Si no se logra, los avisos siguen llegando por la bandeja y por Socket.IO.
- La carpeta `Docs/` (decisiones, diagramas y ERS) sigue sin versionar en git; el README la enlaza con rutas relativas.
- `sqlite3` 6.0.0 marcó su repositorio como sin mantenimiento. Sequelize 6 solo acepta esa librería para SQLite, así que no hay reemplazo sin cambiar de ORM. En producción se usa PostgreSQL; el riesgo queda en desarrollo y pruebas.
- El código de vínculo sigue con 6 dígitos (`VB-######`, C45). Con el tope de 20 errores por IP y 15 min, recorrerlo desde una sola IP lleva unos 50 días (con 10 vehículos en servicio, unas 100 000 pruebas en promedio, a 1 920 por día), pero quien tenga muchas IP aún puede. Alargarlo (por ejemplo 8 caracteres alfanuméricos) cambia lo que teclea el pasajero y obliga a reimprimir los QR: decisión del equipo.
- Las fotos subidas antes de este cambio (`profiles/<id>.jpg`, `incidents/<id>.jpg`, sin carpeta de dueño) dejan de servirse, incluso a su dueño, y su `photoUrl` queda apuntando a una ruta que da 404. En el perfil basta volver a subir o quitar la foto (`removePhoto` borra también el archivo antiguo); las de incidencias no se reemplazan. Si una base de desarrollo tiene fotos reales, hay que volver a subirlas.
- No hay proveedor real de SMS: el documento solo pide simularlo en desarrollo (C10). En producción el registro por teléfono y la recuperación por SMS quedan en 503 hasta integrar uno; el correo y Google siguen funcionando.
- C06 dice que el invitado vence a las 24 h sin actividad, y el JWT de invitado vence a las 24 h de crearse, con o sin actividad (la ventana de `guest_sessions.expires_at` solo lo acorta). Es la lectura conservadora: un invitado activo más de un día tiene que crear otra sesión. Para que la ventana alargue de verdad la sesión habría que darle al JWT un tope más largo (por ejemplo 7 días) o renovarlo con la actividad: decisión del equipo.
- Las propuestas de esta fase que el CEO no revisó (rangos de `operation_settings`, definición de `completionRate`, recorrido como ruta en las incidencias) quedan listadas arriba para que el equipo las confirme.
- Revisión de seguridad, sin resolver porque dependen del despliegue: el número de conexiones de Socket.IO por token, usuario o IP no tiene tope en el código (un proxy inverso debería ponerlo), y el límite por IP no agrupa las direcciones IPv6 de un mismo /64, así que quien controle un bloque IPv6 tiene un cupo por cada dirección. Con `TRUST_PROXY` bien definido y un proxy que limite conexiones y agrupe IPv6 queda cubierto; sin ellos no.
- Revisión de seguridad: la amplificación de eventos por sala (un evento de cierre se entrega a cada socket de la sala) se probó y se descartó: 50 000 entregas costaron unos 33 ms.
- Revisión de seguridad: un lote de GPS atrasado corrige los paraderos `UNREGISTERED` sin revisar, pero no reabre una solicitud que el lote nuevo ya cerró como `UNREGISTERED_PASS`; una marca de agua por viaje con el cierre diferido la evitaría, a costa de rehacer los cierres de las solicitudes.
- Revisión de seguridad: no se limpia el 2FA al restablecer la contraseña por correo, porque quien controle el buzón se saltaría el segundo factor. Si un impostor activa un TOTP en una cuenta ajena, solo el admin lo restablece (`reset-2fa`). Tampoco hay protección de repetición del TOTP (un código capturado vale mientras dure su ventana): exigiría guardar el último paso aceptado.
- Revisión de seguridad: `startShift` y `startTrip` no rechazan el inicio si otro turno en curso tiene el vehículo (la auditoría lo sugería), porque un turno que el conductor olvidó cerrar dejaría sin poder operar al siguiente y no hay un endpoint de admin para cerrar un turno en curso. `createLinkage` ya elige el viaje más reciente.
- Revisión de seguridad: iniciar sesión con Google con un correo que una cuenta de pasajero sin verificar tiene reservado sigue respondiendo 409 (el registro por correo ya no deja reservarlo, pero Google no reemplaza la cuenta reservada).
- Revisión de seguridad: las vinculaciones y solicitudes cerradas no se purgan: son el historial de ACC-07 y borrarlas necesita una decisión del CEO. El tope de 50 solicitudes por vinculación acota su crecimiento. Las filas anteriores al tope siguen en la BD.
- Revisión de seguridad: la purga de tokens de push a los 90 días supone que la app vuelve a registrar el suyo al abrirse; si no lo hace, un dispositivo inactivo 90 días dejaría de recibir push. `PUBLIC_BASE_URL` no exige `https` en producción, solo se normaliza.
- El 500 de `GET /me/history` dentro de un Node 20 es del entorno (`Map.groupBy` exige Node 22); el proyecto pide 22.12 o superior.
