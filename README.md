# VoyBus

![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A5%2022.12-5FA04E?logo=nodedotjs&logoColor=white)
![Expo SDK](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo&logoColor=white)
![React Native](https://img.shields.io/badge/React%20Native-0.88-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?logo=typescript&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white)
![Sequelize](https://img.shields.io/badge/Sequelize-6-52B0E7?logo=sequelize&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-4-010101?logo=socketdotio&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-desarrollo-003B57?logo=sqlite&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-producci%C3%B3n-4169E1?logo=postgresql&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-4-6E9F18?logo=vitest&logoColor=white)

Aplicación de transporte público para Antofagasta. Muestra la red de líneas y paraderos y los vehículos en circulación, y ofrece un flujo distinto según el rol: **invitado, pasajero, conductor y administrador**.

Proyecto del taller de *Desarrollo de Soluciones Móviles* (UCN, 2026-20). Los requerimientos están en la ERS de VoyBus (`Docs/`).

## Estructura del repositorio

| Carpeta | Contenido | Documentación |
| --- | --- | --- |
| [`Backend/`](Backend/) | VoyBus API: REST, Socket.IO, Express y Sequelize (SQLite en desarrollo, PostgreSQL en producción) | [`Backend/README.md`](Backend/README.md), Swagger en `/api/docs` |
| [`Frontend/`](Frontend/) | App Expo con React Native: Android, iOS y web | [`Frontend/README.md`](Frontend/README.md) |
| [`web/`](web/) | Sitio público (landing, legales, soporte, eliminación de cuenta) y panel web de administración, en Next.js | [`web/README.md`](web/README.md) |
| [`Docs/`](Docs/) | ERS, decisiones de requerimientos y diagramas. Los documentos de trabajo no están todos versionados | — |

## Puesta en marcha

Requiere Node.js 22.12 o superior. Detalle, variables de entorno y solución de problemas están en el README de cada carpeta.

```bash
# 1. Backend (http://localhost:3000)
cd Backend
npm install
cp .env.example .env     # completa JWT_SECRET y TOTP_ENCRYPTION_KEY (y ADMIN_SEED_PASSWORD, si quieres elegir la clave)
npm run migrate
npm run seed
npm run dev

# 2. Frontend (en otra terminal)
cd Frontend
npm install
cp .env.example .env     # EXPO_PUBLIC_API_URL apunta al backend
npx expo start --web

# 3. Web pública y panel (en otra terminal, http://localhost:3100)
cd web
npm install
cp .env.example .env.local
npm run dev
```

El registro de pasajero envía un código por correo. En desarrollo se lee en Mailpit (`cd Backend && docker compose up -d`, interfaz en `http://localhost:8025`).

## Cuentas de demostración

`npm run seed` crea al administrador (correo `ADMIN_SEED_EMAIL`, por defecto `ceo@voybus.cl`) y a tres conductores: `carolina.rojas@voybus.cl`, `pedro.soto@voybus.cl` y `ana.fuentes@voybus.cl`. Todas usan como contraseña el valor de `ADMIN_SEED_PASSWORD` del `.env` del backend; si no se define, el seed genera una al azar y la muestra una sola vez en los logs. Los pasajeros se registran desde la app y el invitado entra sin cuenta.

## Pruebas

| Dónde | Comando |
| --- | --- |
| Backend | `cd Backend && npm test` (Vitest) y `npm run lint` |
| Frontend | `cd Frontend && npm test` (reglas puras con `node --test`), `npm run lint` y `npx tsc --noEmit` |
| Web | `cd web && npm test` (Vitest), `npm run lint` y `npm run typecheck` |

## Convenciones

- **Ramas:** `main`, `test` para integrar, y una rama por fase de trabajo, apiladas una sobre otra.
- **Commits:** *Conventional Commits* (`feat`, `fix`, `test`, `docs`, `refactor`).
- **Versiones:** tags anotados `vX.Y.Z`. Un `feat` sube la versión menor y un `fix` la de parche; `test`, `docs` y `refactor` no llevan tag.
- **Idioma:** la interfaz, los mensajes de error y la documentación están en español; el código, las tablas y los identificadores, en inglés.

## Estado

El backend implementa los seis módulos de la ERS (cuentas, red, GPS, viaje y solicitud de parada, conductor y vehículos, administración y avisos). El frontend cubre los cuatro roles, incluido el panel de administración con la gestión de la operación y la bandeja de avisos. El detalle de lo pendiente se lleva fuera del repositorio, en `Docs/pendientes.md`, que no está versionado.
