<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="web/public/brand/voybus-logo-oscuro.svg">
    <img src="web/public/brand/voybus-logo.svg" alt="VoyBus" width="320">
  </picture>
</p>

<p align="center">
  Transporte público de Antofagasta: ves dónde viene tu bus y pides parada desde el teléfono.<br>
  App móvil, API en tiempo real, sitio web y panel de administración.<br>
  Desarrollo de Soluciones Móviles · UCN · 2026-20
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-22-5fa04e?logo=nodedotjs&logoColor=white" alt="Node.js 22">
  <img src="https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white" alt="Express 4">
  <img src="https://img.shields.io/badge/Socket.IO-4-010101?logo=socketdotio&logoColor=white" alt="Socket.IO 4">
  <img src="https://img.shields.io/badge/PostgreSQL-17-4169e1?logo=postgresql&logoColor=white" alt="PostgreSQL 17">
  <img src="https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo&logoColor=white" alt="Expo SDK 58">
  <img src="https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white" alt="Next.js 16">
  <img src="https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white" alt="TypeScript strict">
  <img src="https://img.shields.io/badge/Docker-compose-2496ed?logo=docker&logoColor=white" alt="Docker compose">
</p>

<p align="center">
  <a href="#cómo-funciona">Cómo funciona</a> ·
  <a href="#capturas">Capturas</a> ·
  <a href="#documentación">Documentación</a> ·
  <a href="#puesta-en-marcha">Puesta en marcha</a> ·
  <a href="#contenedores">Contenedores</a> ·
  <a href="#integración-y-despliegue-continuos">CI/CD</a> ·
  <a href="#secretos-y-credenciales">Secretos</a> ·
  <a href="#autores">Autores</a>
</p>

---

## Cómo funciona

El pasajero se vincula al bus en que va (escanea el QR o escribe el código del vehículo) y pide parada en uno de los paraderos que quedan. El conductor recibe la solicitud al instante, con sonido, y como push de prioridad alta si tiene la app en segundo plano. Antes de llegar, el pasajero recibe el aviso «Tu parada es la próxima».

Hay cuatro roles: **invitado** (sin cuenta, solo el viaje en curso), **pasajero**, **conductor** y **administrador**. El administrador arma la red de líneas y paraderos, asigna turnos y vehículos, y revisa incidencias desde la app o desde el panel web.

```mermaid
flowchart LR
  app["App VoyBus<br>Expo · React Native"] -->|"REST con JWT"| api["API<br>Express · Sequelize"]
  app <-->|"Socket.IO<br>posición y solicitudes"| api
  web["Sitio y panel<br>Next.js"] -->|"REST"| api
  api --> db[("PostgreSQL<br>SQLite en desarrollo")]
  api --> fotos[/"Archivos de fotos<br>carpeta uploads/ en disco"/]
  api -->|"push"| expo["Expo Push"]
  api -->|"trazado por calles"| ors["OpenRouteService"]
  api -->|"códigos y enlaces"| smtp["Correo SMTP"]

  classDef voy fill:#26343b,stroke:#f5f7f8,color:#f5f7f8
  classDef dato fill:#f5f7f8,stroke:#26343b,color:#26343b
  class app,api,web voy
  class db,fotos,expo,ors,smtp dato
```

## Capturas

<p align="center">
  <img src="web/public/screenshots/mapa.webp" alt="Mapa con la línea y los buses en circulación" width="22%">
  <img src="web/public/screenshots/qr.webp" alt="Subir al bus con el QR o el código del vehículo" width="22%">
  <img src="web/public/screenshots/parada.webp" alt="Solicitud de parada" width="22%">
  <img src="web/public/screenshots/avisos.webp" alt="Bandeja de avisos" width="22%">
</p>
<p align="center"><sub>Mapa de la línea, subida al bus, solicitud de parada y avisos.</sub></p>

## Documentación

Cada carpeta tiene su README con la instalación, la estructura y las pruebas. La [arquitectura del sistema](Docs/arquitectura.md) explica cómo se conectan las partes por dentro, y el [modelo relacional](Docs/modelo-relacional.md) describe la base de datos.

### API · [`Backend/`](Backend/)

API REST y tiempo real en Node.js, Express, Sequelize y Socket.IO: cuentas y sesiones, red de transporte, GPS, viaje y solicitud de parada, operación del conductor, administración y avisos. Swagger en `/api/docs`.

[README del backend](Backend/README.md) ·
[Instalación](Backend/README.md#instalación-y-ejecución) ·
[Parámetros](Backend/README.md#parámetros) ·
[Ciclos de vida](Backend/README.md#ciclos-de-vida) ·
[Base de datos](Backend/README.md#base-de-datos) ·
[Seguridad](Backend/README.md#seguridad) ·
[Decisiones](Backend/README.md#decisiones) ·
[Modelo relacional](Docs/modelo-relacional.md)

### App móvil · [`Frontend/`](Frontend/)

VoyBus en React Native con Expo y TypeScript, para Android, iOS y web, con un flujo por rol.

[README de la app](Frontend/README.md) ·
[Instalación](Frontend/README.md#instalación-y-ejecución-del-frontend) ·
[Cuentas de prueba](Frontend/README.md#cuentas-y-datos-de-prueba) ·
[Sesión y roles](Frontend/README.md#sesión-y-roles) ·
[Tiempo real y push](Frontend/README.md#tiempo-real-y-push) ·
[Panel de administración](Frontend/README.md#panel-de-administración) ·
[Solución de problemas](Frontend/README.md#solución-de-problemas)

### Sitio web · [`web/`](web/)

Sitio público (landing, privacidad, términos, soporte y eliminación de cuenta) y panel web de administración con indicadores y el catálogo de paraderos, en Next.js.

[README del sitio](web/README.md) ·
[Funcionalidades](web/README.md#funcionalidades) ·
[Instalación](web/README.md#instalación-y-ejecución) ·
[Pruebas y evidencias](web/README.md#pruebas-y-evidencias) ·
[Despliegue](web/README.md#despliegue)

## Puesta en marcha

Requiere Node.js 22.12 o superior. Las tres partes se levantan por separado:

1. **API** (http://localhost:3000):
   ```bash
   cd Backend
   npm install
   cp .env.example .env    # completa JWT_SECRET y TOTP_ENCRYPTION_KEY
   npm run migrate && npm run seed
   npm run dev
   ```
2. **App**, en otra terminal:
   ```bash
   cd Frontend
   npm install
   cp .env.example .env    # EXPO_PUBLIC_API_URL=http://<IP-del-PC>:3000/api/v1
   npx expo start          # Expo Go en el teléfono, o w para abrirla en el navegador
   ```
   El teléfono y el PC deben estar en la misma red. En el teléfono, `localhost` es el propio teléfono: usa la IP del PC.
3. **Sitio y panel** (http://localhost:3100), en otra terminal:
   ```bash
   cd web
   npm install
   cp .env.example .env.local
   npm run dev
   ```

El registro de pasajero envía un código por correo. En desarrollo se lee en Mailpit: `cd Backend && docker compose up -d` y la interfaz queda en http://localhost:8025.

**Cuentas de demostración.** `npm run seed` crea al administrador (`ADMIN_SEED_EMAIL`, por defecto `ceo@voybus.cl`) a tres conductores (`carolina.rojas@voybus.cl`, `pedro.soto@voybus.cl` y `ana.fuentes@voybus.cl`) y a un pasajero verificado (`pasajero@voybus.cl`). Todos usan la clave `ADMIN_SEED_PASSWORD` del `.env`; si no la defines, el seed genera una y la muestra en el log. Otros pasajeros se registran desde la app, y el invitado entra sin cuenta.

## Contenedores

La API, la base de datos y el sitio corren juntos con Docker Compose, desde la raíz:

```bash
cp .env.example .env                   # POSTGRES_PASSWORD (openssl rand -hex 32)
cp Backend/.env.example Backend/.env   # secretos propios, ADMIN_SEED_PASSWORD y CORS_ORIGIN
docker compose up --build              # API en :3000 y sitio en :3100
```

| Servicio | Qué hace |
|---|---|
| `db` | PostgreSQL 17. Los datos viven en el volumen `voybus-pgdata`. |
| `migrate` | Corre las migraciones y el seed una vez, cuando `db` está sano, y termina. |
| `api` | La API en modo producción. Arranca solo si `migrate` terminó bien. Las fotos van al volumen `voybus-uploads`. |
| `web` | El sitio y el panel, compilados con la URL pública y la de la API. |

**Qué resuelve cada parte:**

| Problema | Cómo se resuelve |
|---|---|
| Funciona en un equipo y en otro no | Cada servicio es una imagen con versiones fijas: Node 22.24 sobre Alpine 3.25 y PostgreSQL 17.12, fijados por digest, e instalación con `npm ci` sobre el `package-lock.json`. El mismo `docker compose up` levanta el mismo stack en cualquier equipo y en el servidor. |
| Se pierde la base al recrear el contenedor | La base está en un volumen nombrado, fuera del ciclo de vida del contenedor. `docker compose down` lo conserva; solo `docker compose down -v` lo borra. |
| Imágenes pesadas o con herramientas de más | *Multi-stage build*: el compilador y las herramientas de instalación quedan en la etapa de build. La imagen final no trae npm, corre con el usuario `node` y tiene un healthcheck. |
| Dependencias con vulnerabilidades | `npm audit` y Trivy en cada pull request, y Dependabot cada semana (ver [CI/CD](#integración-y-despliegue-continuos)). |
| Credenciales en el repositorio | Ver [Secretos y credenciales](#secretos-y-credenciales). |

Compose arranca la API en modo producción, así que rechaza los valores de ejemplo y exige secretos propios. La clave de PostgreSQL va en el `.env` de la raíz y no en un *Docker secret*, porque la API necesita la misma clave dentro de `DATABASE_URL`. La app de Expo no va en un contenedor: corre en el teléfono.

## Integración y despliegue continuos

El flujo está en [`.github/workflows/ci.yml`](.github/workflows/ci.yml).

| Evento | Qué corre |
|---|---|
| Pull request a `main` | Toda la verificación. No publica nada. |
| Push a `main` | Lo mismo, y publica las imágenes en GitHub Container Registry con las etiquetas `main` y `sha-<commit>`. |
| Tag `v*` | Lo mismo, con la versión como etiqueta (`v0.104.0` publica `0.104.0`). |
| Manual (`workflow_dispatch`) | Vuelve a correr todo; publica solo sobre `main` o un tag. |

**Etapas:**

1. **Instalación:** `npm ci` con caché de dependencias, en cada carpeta.
2. **Calidad estática:** ESLint, Prettier y TypeScript.
3. **Pruebas unitarias y de API:** la suite del backend sobre SQLite en memoria, la de la app y la del sitio.
4. **Integración:** la suite completa del backend contra un PostgreSQL 17 levantado en el job.
5. **Seguridad:** `npm audit` de las tres carpetas (falla con una vulnerabilidad alta o crítica) y gitleaks sobre los commits.
6. **Build:** compilación del sitio y de las imágenes Docker de la API y del sitio.
7. **Escaneo:** Trivy revisa cada imagen y falla con una vulnerabilidad alta o crítica que tenga arreglo.
8. **Prueba de humo:** levanta el stack completo con Compose y las mismas imágenes que pasó Trivy (sin recompilar), y comprueba la salud de la API, el inicio de sesión del administrador y que el sitio responda.
9. **Publicación:** solo si la prueba de humo pasó, y solo en `main` y tags, las imágenes van a GHCR. Es el único job con permiso de escritura en el registro.
10. **Producción:** pendiente, porque todavía no hay servidor. Se agrega como un job que depende de la publicación y usa el *environment* `production` con aprobación manual.

```mermaid
flowchart LR
  pr["Pull request<br>o push"] --> lint["Lint y tipos"]
  lint --> unit["Pruebas<br>backend, app, sitio"]
  unit --> pg["Integración<br>con PostgreSQL"]
  pg --> sec["Seguridad<br>npm audit, gitleaks"]
  sec --> img["Imágenes<br>build y Trivy"]
  img --> smoke["Prueba de humo<br>compose, login"]
  smoke -->|"solo main y tags"| ghcr["GHCR"]
  ghcr -.->|"aprobación manual"| prod["Producción<br>(pendiente)"]
```

En el workflow los cinco primeros jobs corren en paralelo y las imágenes esperan a que todos pasen; el diagrama los muestra en el orden en que se leen.

`npm audit` acepta una sola excepción: `tar` en el backend. Llega por `sqlite3`, solo se usa al instalar, ninguna versión de `sqlite3` admite la que trae el arreglo, y la imagen de la API lo borra. Los hallazgos de gitleaks ya revisados (claves de prueba de la suite) están en [`.gitleaksignore`](.gitleaksignore) por huella exacta, así que un secreto nuevo sigue bloqueando. Dependabot propone cada semana las actualizaciones de npm, de las imágenes base y de las acciones.

**Si una prueba falla**, el job queda en rojo, los que dependen de él no corren, no se construye ni se publica ninguna imagen, y el pull request no se puede mezclar.

**Protección de `main`** (configurada en GitHub, Settings → Branches):

- Los cambios entran solo por pull request, con una aprobación de otro colaborador. Si llegan commits nuevos, la aprobación se descarta, y las conversaciones deben quedar resueltas.
- Son obligatorios los ocho checks de verificación: Backend, Backend sobre PostgreSQL, App móvil, Sitio web, Seguridad, Imagen api, Imagen web y Prueba de humo del stack. La rama del PR tiene que estar al día con `main`.
- No se permite force push ni borrar la rama.
- El administrador del repositorio puede saltarse la protección en una urgencia, y GitHub deja registrado el salto.
- Si se renombra un job del CI, hay que actualizar la lista de checks obligatorios; si no, los pull requests quedan esperando un check que no existe.

**Pendiente:** el entorno `production` con aprobación manual, cuando exista el servidor.

**Volver atrás:** se despliega la imagen de la versión anterior, que sigue en el registro con su etiqueta.

## Secretos y credenciales

- Los `.env` están en `.gitignore`. El repositorio solo trae `.env.example` sin valores reales, y el backend no arranca en producción con los valores de ejemplo.
- En CI los secretos van en GitHub Secrets. La prueba de humo genera los suyos en cada ejecución.
- gitleaks revisa cada push y pull request.
- **Hay que rotar las credenciales de la rama `frontend-conductor-admin`.** Un commit de esa rama subió un `Backend/.env` con `JWT_SECRET`, `TOTP_ENCRYPTION_KEY` y `ADMIN_SEED_PASSWORD`. Borrar el archivo no basta, porque sigue en el historial de git:
  - esos valores no se usan en ningún despliegue;
  - se generan otros con `openssl rand -hex 32`;
  - la rama se borra o se reescribe sin el archivo.

## Pruebas

| Dónde | Comandos |
|---|---|
| Backend | `npm test` (Vitest y Supertest; con `TEST_DATABASE_URL` corre sobre PostgreSQL) y `npm run lint` |
| App | `npm test`, `npm run lint` y `npx tsc --noEmit` |
| Sitio | `npm test`, `npm run lint`, `npm run typecheck` y `npm run build` |

## Convenciones

- **Commits:** *Conventional Commits* (`feat`, `fix`, `test`, `docs`, `refactor`, `build`, `ci`).
- **Versiones:** tags anotados `vX.Y.Z`. Un `feat` sube la versión menor y un `fix` la de parche; los demás tipos no llevan tag.
- **Idioma:** la interfaz, los mensajes de error y la documentación van en español; el código, las tablas y los identificadores, en inglés.

## Autores

Gabriel Piñones y Sebastián Olmos.
