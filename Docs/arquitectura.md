# VoyBus · Arquitectura del sistema

Cómo está construido VoyBus por dentro. El diagrama del [README](../README.md#cómo-funciona) muestra el contexto: qué piezas hay y con qué servicios externos hablan. Aquí están las piezas por dentro, el recorrido de una solicitud de parada y cómo se despliega. El modelo de datos está aparte, en [`modelo-relacional.md`](modelo-relacional.md).

Contenido:

0. [Estilo arquitectónico](#estilo-arquitectónico)
1. [Componentes](#1-componentes)
2. [Backend por dentro](#2-backend-por-dentro)
3. [App y sitio web](#3-app-y-sitio-web)
4. [Solicitud de parada, de punta a punta](#4-solicitud-de-parada-de-punta-a-punta)
5. [Despliegue](#5-despliegue)

## Estilo arquitectónico

VoyBus es un sistema **cliente-servidor en tres capas**, con un backend **monolito modular**.

```mermaid
flowchart TB
  subgraph presentacion["Capa de presentación"]
    app["App VoyBus<br>Expo · React Native"]
    web["Sitio y panel<br>Next.js"]
  end
  subgraph logica["Capa de lógica de negocio"]
    api["API VoyBus · Express<br>acc · red · gps · via · veh · adm · ntf"]
  end
  subgraph datos["Capa de datos"]
    db[("PostgreSQL")]
    fotos[/"Archivos de fotos<br>en disco"/]
  end
  app -->|"REST y Socket.IO"| api
  web -->|"REST"| api
  api --> db
  api --> fotos
```

| Capa | Qué contiene | Regla |
|---|---|---|
| Presentación | La app de los cuatro roles y el sitio con el panel web | Solo muestra y captura datos. Nunca accede a la base de datos: todo pasa por la API. |
| Lógica de negocio | La API: validación, autenticación, reglas, tiempo real y avisos | Es la única que aplica las reglas y la única que escribe en la base de datos. |
| Datos | PostgreSQL (SQLite en desarrollo) y la carpeta de fotos en disco; la base guarda solo la ruta de cada foto | Guarda el estado. Las restricciones de integridad (claves foráneas, CHECK, índices únicos) refuerzan las reglas de la capa de lógica. |

**Monolito modular.** La API se despliega como una sola unidad, con un proceso y una base de datos. Por dentro se divide en 7 módulos por dominio (ver [2.2](#22-módulos)), cada uno con sus rutas, esquemas de validación y servicios. Un módulo usa a otro importando sus funciones, no por red.

**Dos formas de comunicación:**

- **REST**, de petición y respuesta, para leer y modificar datos.
- **Eventos por Socket.IO**, para lo que debe llegar al instante: la posición del bus, las solicitudes de parada y los avisos.

**Por qué este estilo y no otro:**

- **No son microservicios.** Un equipo de dos personas y un dominio acotado no justifican desplegar, versionar y monitorear servicios separados. El monolito modular mantiene las fronteras entre dominios sin ese costo, y un módulo podría extraerse después si alguno lo necesitara.
- **No es una arquitectura hexagonal ni limpia.** Los servicios usan directamente los modelos de Sequelize, sin puertos ni adaptadores. Es una decisión deliberada: hay un solo ORM, y la abstracción no aportaba nada que se fuera a usar.
- **La capa de lógica es la única puerta.** Las mismas reglas valen para la app, el panel web y cualquier cliente futuro, y los permisos por rol se revisan en un solo lugar.

## 1. Componentes

Tres aplicaciones propias y una base de datos. La app y el sitio solo hablan con la API; la API es la única que toca la base de datos y los servicios externos.

```mermaid
flowchart LR
  subgraph cliente["En el teléfono o el navegador"]
    app["App VoyBus<br>Expo · React Native<br>invitado, pasajero, conductor, admin"]
    web["Sitio y panel web<br>Next.js<br>público + /admin"]
  end
  subgraph servidor["Servidor"]
    api["API VoyBus<br>Express · Sequelize<br>REST /api/v1 + Socket.IO"]
    cron["Tareas programadas<br>node-cron, en el mismo proceso"]
    db[("PostgreSQL<br>SQLite en desarrollo")]
    fotos[/"Archivos de fotos<br>carpeta uploads/ en disco"/]
  end
  subgraph externos["Servicios externos"]
    expo["Expo Push"]
    ors["OpenRouteService"]
    google["Google Sign-In"]
    smtp["Correo SMTP"]
  end

  app -->|"REST con JWT"| api
  app <-->|"Socket.IO"| api
  web -->|"REST con JWT"| api
  api --> db
  api --> fotos
  cron --> db
  api -->|"avisos push"| expo
  expo -.->|"notificación"| app
  api -->|"trazado por calles"| ors
  api -->|"valida el token"| google
  api -->|"códigos y enlaces"| smtp
```

| Componente | Responsabilidad |
|---|---|
| App (`Frontend/`) | Interfaz de los cuatro roles. Envía la posición GPS cuando conduce un conductor y recibe en tiempo real las posiciones, las solicitudes de parada y los avisos. |
| Sitio y panel (`web/`) | Sitio público (landing, privacidad, términos, soporte, eliminación de cuenta) y panel web del administrador con indicadores y el catálogo de paraderos. |
| API (`Backend/`) | Reglas de negocio, autenticación, persistencia, tiempo real y avisos. Expone REST en `/api/v1` (documentado con Swagger en `/api/docs`) y Socket.IO en el mismo puerto. |
| Tareas programadas | Corren dentro del proceso de la API (ver [2.4](#24-tareas-programadas)). |
| Base de datos | 25 tablas, iguales en SQLite y PostgreSQL. |
| Archivos de fotos | Fotos de perfil e incidencias, procesadas con `sharp` y guardadas como archivos en `uploads/` (en Docker, el volumen `voybus-uploads`). La base solo guarda su ruta en `photo_url`, y la API las sirve solo a su dueño o a un administrador. |

## 2. Backend por dentro

### 2.1 Capas de una petición

Cada petición REST pasa por la misma cadena. Los módulos no se llaman por HTTP entre ellos: un servicio importa las funciones de otro módulo.

```mermaid
flowchart LR
  req["Petición HTTP"] --> mw["Middlewares globales<br>helmet · cors · JSON<br>requestId · requestLogger"]
  mw --> router["Router del módulo<br>/api/v1/…"]
  router --> auth["auth<br>JWT, rol y sesión vigente"]
  auth --> val["validate<br>esquema zod"]
  val --> svc["Servicio<br>reglas de negocio"]
  svc --> models["Modelos Sequelize"]
  models --> db[("Base de datos")]
  svc --> rt["realtime<br>Socket.IO"]
  svc --> ntf["ntf<br>avisos y push"]
  svc -.->|"error"| err["errorHandler<br>respuesta { error }"]
```

- **Validación en el borde:** `validate` revisa el cuerpo, la consulta y los parámetros con zod antes de llegar al servicio. Las variables de entorno se validan al arrancar (`config/env.js`): si falta una, o en producción hay un secreto de ejemplo o filtrado, el proceso no arranca.
- **Errores:** los servicios lanzan errores tipados (`shared/errors.js`) y `errorHandler` los convierte en una respuesta `{ error: { code, message, details } }` con su código HTTP.
- **Transacciones:** las operaciones que tocan varias tablas corren en una transacción. En SQLite se encolan de a una, porque tiene un solo escritor; PostgreSQL no usa la cola.

### 2.2 Módulos

| Módulo | Ruta base | Qué hace |
|---|---|---|
| `acc` | `/api/v1` (`/auth`, `/me`, `/guest`) | Registro, verificación por correo o SMS, inicio de sesión (contraseña, Google y segundo factor TOTP), sesiones revocables, perfil, preferencias, favoritos, historial y eliminación de cuenta. |
| `red` | `/api/v1` y `/api/v1/admin` | Líneas, recorridos, paraderos, horarios y búsqueda. El trazado de cada recorrido se pide a OpenRouteService. |
| `gps` | `/api/v1/driver` y `/api/v1` | Recibe la posición del bus en lotes, detecta el paso por cada paradero, la próxima parada y los desvíos, y difunde la posición en vivo. |
| `via` | `/api/v1` (`/links`) | Vinculación del pasajero o invitado a un bus (QR o código) y ciclo de vida de la solicitud de parada. |
| `veh` | `/api/v1/driver` | Turno y viajes del conductor: iniciar y finalizar, estado del vehículo e incidencias con foto. |
| `adm` | `/api/v1/admin` | Cuentas de conductores, red, vehículos, turnos, incidencias, monitor de la operación y métricas. |
| `ntf` | `/api/v1` | Bandeja de avisos, preferencias por tipo, registro de teléfonos para push y envío por Expo Push. |

Código compartido en `shared/`: JWT, contraseñas, TOTP, cifrado, límites por IP, paginación, fechas en la zona horaria de Antofagasta, geometría, correo y subida de fotos.

### 2.3 Tiempo real

Socket.IO comparte el puerto de la API. Al conectarse, el socket se autentica con el mismo JWT o con la sesión de invitado (`realtime/socketAuth.js`) y entra a sus salas fijas. Después se suscribe a líneas y viajes, con un tope de salas por socket (`realtime/limits.js`).

| Sala | Quién entra | Para qué |
|---|---|---|
| `user:<id>` | cada cuenta | sus avisos (`notification:new`) |
| `guest:<id>` | cada invitado | sus avisos |
| `session:<jti>` | cada sesión | cerrar el socket al revocar la sesión |
| `admin` | administradores | posiciones y fin de viaje de toda la operación |
| `line:<id>` | quien mira una línea en el mapa (`line:subscribe`) | posiciones de los buses de esa línea |
| `trip:<id>` | pasajeros vinculados y el conductor (`trip:subscribe`) | posición del viaje, solicitudes de parada y fin del viaje |

| Evento | Sale hacia | Cuándo |
|---|---|---|
| `vehicle:position` | `line:`, `trip:` y `admin` | llega un lote de posiciones del conductor |
| `stop:requested` | `trip:` | un pasajero pide parada |
| `request:status` | `trip:` | una solicitud pasa a próxima, se cierra o se cancela |
| `trip:ended` | `line:`, `trip:` y `admin` | el viaje termina o se cancela |
| `notification:new` | `user:` o `guest:` | se crea un aviso para esa persona |

### 2.4 Tareas programadas

`jobs/index.js` las arranca con `node-cron` en la zona horaria de Antofagasta, y se detienen en el apagado ordenado del servidor.

| Frecuencia | Tarea |
|---|---|
| Cada minuto | Cerrar viajes vencidos; marcar turnos no realizados; avisar turnos próximos al conductor; detectar viajes sin GPS (aviso al conductor y al admin); detectar turnos que no se iniciaron a tiempo (aviso al admin). |
| Cada noche, desde las 03:00 | Borrar avisos antiguos, cuentas sin verificar, teléfonos de push vencidos y sesiones de invitado expiradas. |

### 2.5 Avisos

Un aviso siempre crea una fila en `notifications` y se publica por Socket.IO. Después, según las preferencias del rol, sale también como push por Expo Push. Los avisos de seguridad de la operación no se pueden desactivar: la parada próxima, el GPS perdido y el estado del vehículo.

La única excepción es la solicitud de parada que recibe el conductor. Llega solo como push de prioridad alta, sin fila en la bandeja, porque en primer plano la tarjeta de alertas ya suena y la muestra.

## 3. App y sitio web

### 3.1 App

`Frontend/src/app` usa expo-router. Cada grupo de rutas tiene su propio layout, que revisa el rol de la sesión y redirige si no corresponde.

```mermaid
flowchart TB
  root["_layout<br>sesión, tema y avisos"] --> auth["login · register · (auth)<br>entrada y recuperación"]
  root --> tabs["(tabs) · pasajero e invitado<br>home · explore · viaje · avisos"]
  root --> pas["(pasajero)<br>detalle de línea y paradero"]
  root --> vincular["vincular<br>QR o código del bus"]
  root --> user["(user) · cuenta<br>perfil, seguridad, preferencias,<br>favoritos, historial"]
  root --> driver["(driver) · DriverView<br>turno, viajes, GPS,<br>alertas de parada, incidencias"]
  root --> admin["(admin) · AdminView<br>operación, red, turnos,<br>vehículos, incidencias, avisos"]

  auth & tabs & pas & vincular & user & driver & admin --> svc["src/services<br>api.ts (REST) · realtime.ts (Socket.IO)<br>pushService.ts · driverGpsBuffer.ts"]
  svc --> api["API VoyBus"]
```

- **Sesión:** `services/session.tsx` guarda el token en almacenamiento seguro (`storage.ts`, con SecureStore) y expone el estado (`none`, `guest`, `user`, `driver` o `admin`). El layout raíz decide adónde va cada rol.
- **Datos:** `services/api.ts` centraliza las llamadas REST, el token y los errores de la API. El tiempo real usa un solo socket por sesión (`realtime.ts`).
- **GPS del conductor:** `driverGpsBuffer.ts` junta las posiciones y las envía en lotes; si se corta la conexión, las guarda y las reenvía después.
- **Push:** `pushService` pide permiso y registra el teléfono. En Android crea el canal `stop-alerts` de prioridad alta para el conductor y decide qué avisos se muestran con la app abierta.
- **Lógica pura:** las reglas sin interfaz están en archivos `.ts` con sus pruebas `node --test`, separadas de los componentes.

### 3.2 Sitio web

`web/src/app` usa el App Router de Next.js:

- `(public)`: landing, privacidad, términos, soporte y eliminación de cuenta. Son páginas estáticas, con SEO (`sitemap`, `robots` y Open Graph).
- `admin/ingresar` y `admin/(panel)`: el panel del administrador. Inicia sesión contra la misma API, muestra indicadores y gestiona el catálogo de paraderos, y no se indexa (`X-Robots-Tag: noindex`).

## 4. Solicitud de parada, de punta a punta

El flujo principal de VoyBus. Los estados de la solicitud son `SENT`, `NEXT` y `CLOSED`.

```mermaid
sequenceDiagram
  autonumber
  actor P as Pasajero
  participant AP as App del pasajero
  participant API as API
  participant DB as Base de datos
  participant RT as Socket.IO
  participant PUSH as Expo Push
  participant AC as App del conductor
  actor C as Conductor

  P->>AP: escanea el QR o escribe el código del bus
  AP->>API: POST /links
  API->>DB: crea la vinculación al viaje en curso
  AP->>RT: trip:subscribe
  P->>AP: elige su paradero
  AP->>API: POST /links/:id/stop-requests (Idempotency-Key)
  API->>DB: solicitud en estado SENT
  API->>RT: stop:requested en la sala trip:
  RT-->>AC: la tarjeta de alertas suena y vibra
  API->>PUSH: push de prioridad alta al conductor
  PUSH-->>AC: llega aunque la app esté en segundo plano
  AC-->>C: «Nueva solicitud de parada en …»

  loop mientras el bus avanza
    AC->>API: POST /driver/trips/:id/locations (lote de posiciones)
    API->>RT: vehicle:position
    RT-->>AP: el bus se mueve en el mapa
  end

  API->>DB: el paradero pedido es el siguiente: solicitud NEXT
  API->>RT: request:status
  API->>PUSH: aviso STOP_NEXT al pasajero
  PUSH-->>AP: «Tu parada es la próxima»
  API->>DB: el bus pasa el paradero: solicitud CLOSED
  API->>RT: request:status
```

- **Reintentos:** la solicitud lleva `Idempotency-Key`, así que reintentarla no la duplica ni vuelve a avisar al conductor.
- **Cierre:** si el viaje termina antes, cada solicitud abierta se cierra y el pasajero recibe «El viaje termina antes» o «Viaje cancelado».

## 5. Despliegue

### 5.1 Contenedores

`compose.yaml` levanta el sistema completo con las mismas imágenes que construye el CI. La app no va en un contenedor: corre en el teléfono y apunta a la URL pública de la API.

```mermaid
flowchart LR
  telefono["App en el teléfono"]
  navegador["Navegador"]
  subgraph compose["Docker Compose"]
    web["web :3100<br>sitio y panel"]
    api["api :3000<br>REST y Socket.IO"]
    migrate["migrate<br>migraciones y seed, una vez"]
    db[("db<br>PostgreSQL 17")]
    uploads[/"volumen voybus-uploads<br>archivos de fotos"/]
    pgdata[("volumen<br>voybus-pgdata")]
  end
  telefono -->|"REST y Socket.IO"| api
  navegador --> web
  navegador -->|"el panel llama a la API"| api
  api --> db
  migrate --> db
  api --- uploads
  db --- pgdata
```

- **Orden de arranque:** `db` sano → `migrate` termina bien → `api` sana → `web`. Si una migración falla, la API no arranca.
- **Datos:** la base y las fotos viven en volúmenes nombrados que sobreviven a recrear los contenedores.
- **Secretos:** la API lee los suyos de `Backend/.env`, y la clave de PostgreSQL sale del `.env` de la raíz. Ninguno está en el repositorio.

### 5.2 Del commit a la imagen

```mermaid
flowchart TB
  dev["Commit"] --> pr["Pull request a main"]
  pr --> ci["CI: lint, tipos, pruebas,<br>PostgreSQL, seguridad"]
  ci --> img["Imágenes api y web<br>build + Trivy"]
  img --> smoke["Prueba de humo<br>compose, salud y login"]
  smoke --> review["Aprobación y merge<br>(main protegida)"]
  review --> main["Push a main o tag v*"]
  main --> ghcr["GHCR<br>ghcr.io/…-api y -web"]
  ghcr -.->|"pendiente: aprobación manual"| prod["Servidor de producción"]
```

El detalle de cada etapa está en el README, en [Integración y despliegue continuos](../README.md#integración-y-despliegue-continuos).
