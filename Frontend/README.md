# VoyBus · Frontend

Aplicación de transporte público para Antofagasta, hecha con React Native y Expo. Corre en Android, iOS y navegador. Muestra líneas, paraderos y vehículos en vivo, y ofrece flujos distintos según el rol:

- **Invitado:** consulta la red y se vincula a un viaje sin crear cuenta.
- **Pasajero:** además tiene perfil, favoritos, historial, preferencias, verificación en dos pasos y avisos.
- **Conductor:** administra su turno y sus viajes, comparte el GPS y recibe alertas de parada.
- **Administrador:** gestiona la operación y la red, y monitorea los viajes en vivo.

Proyecto del taller de *Desarrollo de Soluciones Móviles* (UCN, 2026-20). Los requerimientos están en la ERS de VoyBus. El backend (API REST y tiempo real) vive en la carpeta `Backend` y se llama **VoyBus API**.

## Tecnologías

- React Native `0.88.1` y React `19.3.0`.
- Expo SDK `~58` con Expo Router (rutas tipadas y React Compiler activados en `app.json`).
- TypeScript `~6.0` (modo estricto).
- Socket.IO (`socket.io-client`) para el tiempo real.
- Mapa con Leaflet y teselas de OpenStreetMap: `react-leaflet` en navegador y `react-native-webview` en Android e iOS.
- `expo-camera` (escaneo de QR), `expo-location` (GPS), `expo-notifications` (push), `expo-secure-store` (token).
- API REST con `fetch`, sin librería de cliente.

Las versiones exactas están en `package.json`.

## Requisitos previos

- Node.js 22.12 o superior y npm.
- El backend VoyBus en ejecución (ver «Puesta en marcha del backend»).
- Un navegador moderno, o la app Expo Go en el teléfono. Las notificaciones push y el mapa en Android e iOS tienen límites (ver «Pendientes conocidos»).
- Opcional: Docker, para el servidor de correo de pruebas (Mailpit), que entrega los códigos de verificación del registro.

## Instalación y ejecución del frontend

1. Abre una terminal en la carpeta `Frontend` e instala las dependencias:

```bash
npm install
```

2. Crea un archivo `.env` en la raíz del frontend copiando `.env.example`:

```bash
cp .env.example .env
```

```env
EXPO_PUBLIC_API_URL=http://localhost:3000/api/v1
```

   - El puerto debe coincidir con el `PORT` del `.env` del backend (3000 por defecto).
   - La URL **incluye** `/api/v1`: los servicios piden rutas como `/auth/login`. Sin ese final, `src/services/api.ts` rechaza la solicitud.
   - Si pruebas desde un teléfono, `localhost` apunta al teléfono. Usa la IP local del computador donde corre el backend, por ejemplo `http://<ip-local>:3000/api/v1`.

3. Inicia Expo:

```bash
npx expo start --web
```

   Después de cambiar el `.env`, reinicia limpiando la caché, porque las variables `EXPO_PUBLIC_` se fijan al arrancar:

```bash
npx expo start --web --clear
```

Scripts de `package.json`: `npm start`, `npm run android`, `npm run ios`, `npm run web`, `npm run lint` y `npm test`.

## Puesta en marcha del backend

El detalle completo está en `Backend/README.md`. Resumen para desarrollo, desde la carpeta `Backend`:

```bash
npm install
cp .env.example .env
```

Completa en `Backend/.env`:

| Variable | Valor |
| --- | --- |
| `PORT` | `3000` (o el puerto que prefieras) |
| `JWT_SECRET` | cadena aleatoria de al menos 32 caracteres |
| `TOTP_ENCRYPTION_KEY` | cadena aleatoria de 64 caracteres hexadecimales |
| `ADMIN_SEED_EMAIL` | correo del administrador de prueba (el `.env.example` trae `ceo@voybus.cl`) |
| `ADMIN_SEED_PASSWORD` | opcional, mínimo 8 caracteres; si falta, el seed genera una y la muestra en los logs |

Genera cada clave con:

```bash
openssl rand -hex 32
```

Luego crea las tablas, siembra los datos de prueba y arranca el servidor:

```bash
npm run migrate
npm run seed
npm run dev
```

El servidor queda en `http://localhost:3000` y su documentación Swagger en `http://localhost:3000/api/docs`. Las migraciones no se ejecutan solas: corre `npm run migrate` y `npm run seed` al menos una vez. El archivo `data/voybus.sqlite` se crea automáticamente.

## Cuentas y datos de prueba

El seed crea el administrador, 3 conductores y un catálogo de demostración: 3 líneas con ida y vuelta y sus horarios, al menos 10 paraderos, al menos 10 vehículos y turnos de hoy con viajes en curso.

Las cuentas sembradas comparten una contraseña: el valor de `ADMIN_SEED_PASSWORD` que tenía el `.env` del backend al ejecutar `npm run seed`, o la que el seed mostró en los logs si no estaba definida.

| Rol | Correo | Pantalla de destino |
| --- | --- | --- |
| Administrador | el valor de `ADMIN_SEED_EMAIL` | Panel de administración |
| Conductor | `carolina.rojas@voybus.cl` | Panel del conductor |
| Conductor | `pedro.soto@voybus.cl` | Panel del conductor |
| Conductor | `ana.fuentes@voybus.cl` | Panel del conductor |
| Pasajero | `pasajero@voybus.cl`, u otro creado desde la pantalla de registro | Mapa (inicio) |
| Invitado | botón «Continuar como invitado» | Mapa (inicio) |

El registro de pasajero envía un código de 6 dígitos por correo (o por SMS si se registra con teléfono). Para leer los correos en desarrollo, levanta Mailpit desde `Backend`:

```bash
docker compose up -d
```

Los correos aparecen en `http://localhost:8025`. Requiere Docker en ejecución.

Para ver vehículos moviéndose sin un conductor real, `npm run simulate` en `Backend` envía GPS por los viajes en curso (requiere la API en marcha y la misma `ADMIN_SEED_PASSWORD` del seed).

## Estructura de `src/`

```text
src/
├── app/                      # rutas de Expo Router (cada archivo es una pantalla)
│   ├── (admin)/              # AdminView.tsx: panel de administración
│   ├── (auth)/               # recuperar.tsx: recuperación de contraseña
│   ├── (driver)/             # DriverView.tsx: panel del conductor
│   ├── (pasajero)/           # linea/[id].tsx y paradero/[id].tsx: detalle de línea y paradero
│   ├── (tabs)/               # pestañas de invitado y pasajero: home, explore, viaje/, avisos
│   ├── (user)/               # cuenta: editar-perfil, cambiar-contrasena, seguridad,
│   │                         #   preferencias, favoritos, historial
│   ├── index.tsx             # redirección según la sesión
│   ├── login.tsx
│   ├── register.tsx          # registro y verificación por código
│   ├── profile.tsx
│   ├── vincular.tsx          # entrada del enlace profundo del QR del bus
│   └── _layout.tsx
├── components/
│   ├── account/              # pantallas de cuenta: perfil, foto, QR, tema, contraseña
│   ├── admin/                # secciones del panel, formularios, reglas puras y hooks
│   ├── auth/                 # login, registro, verificación, botón de Google
│   ├── driver/               # turno, viajes, GPS, alertas de parada, justificación, incidencias
│   ├── map/                  # MapView (WebView) y MapView.web (react-leaflet)
│   ├── network/              # líneas, paraderos, horarios, favoritos y posiciones en vivo
│   ├── notices/              # lista de avisos, historial y contador de no leídos
│   ├── passenger/            # vinculación, QR, viaje activo y solicitudes de parada
│   ├── ui/                   # Button, Card, Banner, TextField, ConfirmDialog y similares
│   ├── MapPanelLayout.tsx    # mapa + panel (conductor y administrador)
│   └── app-tabs.tsx          # barra de pestañas (con variante .web)
├── constants/                # theme.ts
├── hooks/                    # tema y modo de color, copiar al portapapeles, cerrar sesión
├── lib/                      # a11y.ts y lib/forms (validación, cuenta regresiva)
└── services/                 # acceso al backend, sesión, tiempo real y push
    ├── activeTrip/           # estado del viaje activo del pasajero
    └── admin/                # servicios del administrador
```

El alias `@/*` apunta a `src/*`.

## Sesión y roles

`SessionProvider` (en `src/services/session.tsx`) administra la sesión y se consume con `useSession`. Los estados son:

- `restoring`: se intenta recuperar una cuenta guardada y, si no hay, una sesión de invitado guardada.
- `none`: sin sesión; se muestra el login.
- `guest`: invitado.
- `user`: pasajero autenticado.
- `driver`: conductor (rol `DRIVER` de la cuenta).
- `admin`: administrador (rol `ADMIN` de la cuenta).

`src/app/index.tsx` redirige según el estado: `restoring` muestra un indicador de carga, `none` va a `/login`, `guest` y `user` van a `/(tabs)/home`, `driver` va a `/(driver)/DriverView` y `admin` va a `/(admin)/AdminView`. El layout de `(tabs)` también envía al administrador a su panel.

Si la cuenta tiene verificación en dos pasos, `signIn` devuelve `'2fa'` y la sesión queda a la espera del código (`pendingTwoFactor`, `confirmTwoFactor`). Cuando una solicitud responde 401 o el socket pierde la autenticación, la sesión se cierra en el dispositivo y deja un aviso. `signOut` revoca la sesión en el backend.

## Comunicación con el backend

Todas las solicitudes pasan por `src/services/api.ts`: lee la URL base de `EXPO_PUBLIC_API_URL` (nunca está escrita en el código), agrega el token, entrega el mensaje de error del backend (`{ error: { code, message } }`) y avisa a la sesión cuando el token vence. Exporta también `fetchAllPages`, que recorre las páginas de una lista.

| Servicio (`src/services/`) | Responsabilidad |
| --- | --- |
| `api.ts` | Cliente HTTP, token, errores y paginación completa |
| `authService.ts` | Login (con 2FA), Google, registro por correo o teléfono, verificación, recuperación y cambio de contraseña, 2FA |
| `guestService.ts` | Sesión de invitado |
| `meService.ts` | Perfil, foto, cambio de correo, preferencias, favoritos e historial |
| `linksService.ts` | Vinculación con un vehículo (vista previa, crear, consultar, desvincular) y solicitudes de parada |
| `liveService.ts` | Vehículos en vivo de una línea y de toda la operación (admin) |
| `networkService.ts` | Líneas, paraderos, recorridos y búsqueda |
| `driverService.ts` | Turnos, viajes, estado del vehículo, justificación de atrasos, GPS e incidencias |
| `driverGpsBuffer.ts` | Buffer de lecturas GPS y lotes de envío |
| `admin/` | Conductores, vehículos, turnos y viajes, red, incidentes, ajustes y resumen del administrador |
| `notificationsService.ts` | Lista y lectura de avisos y registro del token push |
| `pushService.ts` | Registro del dispositivo para push y toques sobre notificaciones |
| `realtime.ts` | Conexión Socket.IO, salas y eventos |
| `session.tsx` | Estado global de sesión |
| `storage.ts` | Almacenamiento del token (SecureStore en móvil, `localStorage` en web) |
| `themePreference.ts` | Tema claro, oscuro o automático (cuenta e invitado) |
| `activeTrip/` | Estado del viaje activo del pasajero |

## Tiempo real y push

**Socket.IO** (`src/services/realtime.ts`):

- `connectRealtime` abre el socket con el token de la sesión (cuenta o invitado) y lo vuelve a abrir si el token cambia. `SessionProvider` lo conecta al restaurar o iniciar sesión y lo cierra al salir.
- El cliente se suscribe a salas con `subscribeLine` (`line:subscribe`) y `subscribeTrip` (`trip:subscribe`). Las salas activas se vuelven a unir tras cada reconexión y `onRealtimeReconnect` avisa para recargar lo perdido durante el corte. Si el servidor responde `RATE_LIMITED`, reintenta con esperas de 1, 2 y 4 s.
- El servidor une cada socket, al conectar, a su sala personal y, si es administrador, a la sala `admin` (ver `Backend/src/realtime/index.js`).
- Eventos: `vehicle:position`, `trip:ended`, `request:status`, `stop:requested` y `notification:new`. Se escuchan con `onRealtime`.

**Contador de no leídos** (`src/components/notices/unreadStore.ts`): `useUnreadSync` lo mantiene para invitado, pasajero y administrador. Se lee de `GET /notifications?unread=true` al iniciar, al volver la app a primer plano (o la pestaña a visible en web) y se actualiza con cada `notification:new`. Lo muestran la pestaña Avisos y la sección Avisos del panel.

**Push** (`src/services/pushService.ts`):

- `registerForPush` pide permiso, obtiene el token de Expo y lo registra en `/push-tokens`. Devuelve `skipped` con el motivo en web, en simuladores, en Expo Go de Android, sin permiso o si falta el `projectId` de EAS.
- Pasajero e invitado se registran al entrar a `(tabs)`; el administrador, al entrar a `AdminView` (`use-admin-push.ts`).
- Al tocar una notificación, el pasajero va a `/viaje` si el aviso es de un viaje y a `/avisos` en los demás casos. El administrador va a `AdminView` y se abre la sección o el viaje del aviso.

## Panel de administración

`src/app/(admin)/AdminView.tsx` muestra el mapa con los vehículos en circulación (`use-admin-live.ts`: sala `admin` más `GET /admin/live`) y, debajo, las secciones de `src/components/admin/sections.ts`:

| Sección | Contenido |
| --- | --- |
| Avisos | Alertas de la operación, con contador de no leídos |
| Conductores | Cuentas y estado de los conductores |
| Vehículos | Flota, patentes, estado operativo y código QR de vinculación |
| Turnos y viajes | Asignaciones y cumplimiento |
| Líneas y paraderos | Recorridos, horarios y paraderos |
| Incidentes | Reportes de conductores y su revisión |
| Métricas y ajustes | Indicadores y parámetros de operación |

Cada sección es un `ExpandableSection` que muestra su panel (`SECTION_BODIES` en `SectionBodies.tsx`) solo mientras está abierta. Un aviso o un toque en un marcador del mapa abre el destino correspondiente: una incidencia, los vehículos, los turnos o el panel de un viaje en vivo (`LiveTripPanel`).

Convenciones del panel:

- **Reglas puras** en archivos `*Rules.ts` (`adminNoticeRules.ts`, `incidentRules.ts`, `networkRules.ts`, `pagedRules.ts`, `pickerRules.ts`, `settingsRules.ts`, `shiftRules.ts`, `vehicleRules.ts`), cada uno con su `*.test.ts` al lado. No importan valores de `@/` ni de librerías, solo `import type`, porque corren con `node --test`, que no resuelve el alias. El único import de valor es relativo y con extensión `.ts` (`pickerRules.ts` importa `labels.ts`).
- **Listas paginadas** con `usePagedList` (`use-paged-list.ts`): carga por páginas, "cargar más", reintento y reemplazo de una fila sin recargar la lista.
- **Selectores completos** (por ejemplo, el de vehículos y el de conductores) cargan todas las páginas con `fetchAllPages`, en vez de mostrar solo la primera.
- **Acciones con confirmación** mediante `usePanelAction` y `ConfirmDialog`. Una acción que el backend responde con 409 se confirma reenviándola con `force`.

## Estado de implementación

Lo que existe hoy en el frontend, por rol y módulo:

| Rol / módulo | Qué funciona |
| --- | --- |
| Acceso y cuenta | Login con correo o teléfono, registro por correo o teléfono con código de verificación, acceso como invitado, recuperación de contraseña (`(auth)/recuperar`), cierre de sesión con confirmación. «Continuar con Google» solo aparece si hay un client ID de la plataforma configurado (ver «Variables de entorno y seguridad») |
| Perfil y seguridad (pasajero) | Editar perfil y foto, cambiar correo, cambiar contraseña, verificación en dos pasos (`seguridad`), preferencias de avisos y tema, favoritos de líneas y paraderos, historial |
| Mapa y red | Pestañas Mapa y Líneas, detalle de línea y de paradero, búsqueda, posiciones de vehículos en vivo, favoritos |
| Viaje del pasajero | Vincularse a un vehículo por QR (cámara o enlace profundo `voybus://vincular?codigo=...`) o por código, ver el viaje activo, solicitar y cancelar paradas, desvincularse |
| Conductor | Turno y viajes (iniciar y finalizar), estado del vehículo, envío de GPS en lotes, alertas de parada en tiempo real, justificación de atrasos, historial de turnos, reporte de incidencias con foto |
| Administración | Las siete secciones del panel, con alta, edición y baja según la sección; monitor de vehículos y de un viaje en vivo en el mapa |
| Avisos | Pestaña Avisos y push para pasajero e invitado; sección Avisos del administrador con push |

El backend implementa los seis módulos de la ERS; esta tabla describe solo el frontend.

## Pruebas y calidad

```bash
npm test              # node --experimental-strip-types --test "src/**/*.test.ts"
npm run lint          # expo lint (ESLint)
npx tsc --noEmit      # verificación de tipos
```

- Las pruebas cubren lógica pura (reglas del panel, buffer de GPS, justificación, alertas de parada, cliente HTTP). No hay pruebas de componentes: cada `*.test.ts` está junto al archivo que prueba.
- Estilo de código: comillas simples y líneas de hasta 100 caracteres. El frontend no tiene configuración de Prettier propia; la del backend usa los mismos valores (`Backend/.prettierrc.json`).
- Antes de cerrar un cambio, corre `npm test`, `npm run lint` y `npx tsc --noEmit`.

## Pendientes conocidos

- **Mapa en Android e iOS:** usa un `WebView` con Leaflet y teselas de OpenStreetMap, y carga Leaflet desde `unpkg.com`. Sin internet muestra «No se pudo mostrar el mapa». No hay un mapa nativo.
- **Push:** no funciona en navegador ni en Expo Go de Android. Requiere un development build y un dispositivo físico con el `projectId` de EAS configurado.
- **Push del administrador:** el registro del token y el toque sobre la notificación no se han probado en un dispositivo.
- **Panel de avisos del administrador:**
  - Solo cuatro tipos de aviso tienen título e ícono propios: `NEW_INCIDENT`, `VEHICLE_OUT_OF_SERVICE`, `LOCATION_STALE` y `SHIFT_NOT_STARTED`. Los demás se muestran como «Aviso».
  - No permite borrar avisos, solo marcarlos como leídos (uno o todos).
  - El filtro vuelve a «Todos» cada vez que se cierra y se reabre la sección.

## Solución de problemas

- **Cambié el `.env` y no se refleja:** reinicia con `npx expo start --web --clear`.
- **«No se pudo conectar con el servidor»:** el backend está apagado o `EXPO_PUBLIC_API_URL` apunta a otra dirección o puerto.
- **«EXPO_PUBLIC_API_URL debe terminar en /api/v1»:** corrige la URL del `.env`.
- **«Falta configurar EXPO_PUBLIC_API_URL»:** no existe el `.env` o la variable está vacía.
- **`npm run migrate` falla o no crea tablas:** borra `data/voybus.sqlite*` en `Backend` y repite `npm run migrate` y `npm run seed`.
- **`docker compose up -d` falla:** inicia Docker y espera a que el motor esté en ejecución.
- **No llegan notificaciones push:** revisa los límites de «Pendientes conocidos»; en Expo Go de Android, en navegador y en simuladores no funcionan.

## Variables de entorno y seguridad

| Variable | Uso |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | URL base de la API, con `/api/v1` al final. Obligatoria |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | Client ID de Google por plataforma. Opcionales: sin el de la plataforma, el botón «Continuar con Google» no aparece |

- Mantén `.env` fuera del control de versiones (`.gitignore` ya lo excluye) y comparte solo `.env.example`, sin credenciales.
- Las variables `EXPO_PUBLIC_` son públicas y se incorporan al bundle de la aplicación. No guardes en ellas claves, contraseñas ni tokens.
- No subas al repositorio contraseñas reales: las cuentas de prueba usan la contraseña definida en el `.env` del backend.
- Los tokens de sesión los gestionan `authService.ts`, `guestService.ts` y `storage.ts`.

## Convenciones del repositorio

- Ramas: `main`, `test` y una rama por fase de trabajo.
- Mensajes de commit con *Conventional Commits* (`feat`, `fix`, `test`, `docs`, `refactor`, `style`).
- Versiones: tags anotados `vX.Y.Z`, solo para cambios `feat` (versión menor) y `fix` (parche).
