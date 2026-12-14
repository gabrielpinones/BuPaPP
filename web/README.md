# VoyBus Web

![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-5-6E9F18?logo=vitest&logoColor=white)

Plataforma web de VoyBus, la app de transporte público de Antofagasta. Tiene dos partes:

- **Sitio público:** presenta la app y reúne la información legal, el soporte y la solicitud de eliminación de cuenta. No requiere iniciar sesión.
- **Panel de administración:** dashboard con indicadores y gráficos, y administración del catálogo de paraderos contra la API real de VoyBus (`../Backend`).

Corresponde a la Cátedra III del curso *Desarrollo de Soluciones Móviles* (UCN, 2026-2), adaptada de «RockDex» a VoyBus. El catálogo de rocas se reemplaza por el de paraderos:

| Enunciado (roca) | VoyBus (paradero) |
| --- | --- |
| ID, nombre | ID, código y nombre |
| Clasificación (ígnea, sedimentaria, metamórfica) | Sector de la ciudad: Norte, Centro, Sur |
| Descripción | Descripción |
| Composición | Equipamiento (refugio, asiento, luminaria…) |
| Color | Dirección |
| Textura | Accesibilidad |
| Formación | Referencia cercana |
| Imagen | URL de la foto |
| Estado | Activo o inactivo |
| Fecha de registro | Fecha de alta |
| Rocas más descubiertas | Paraderos con más solicitudes de parada |

## Funcionalidades

### Sitio público

| Ruta | Contenido |
| --- | --- |
| `/` | Landing: navbar, hero con propuesta de valor, botones simulados de Google Play y App Store, funciones, capturas reales de la app, preguntas frecuentes (7), CTA final y footer con contacto, soporte y legales |
| `/privacidad` | Política de privacidad con sus 10 secciones: responsable, datos recopilados, finalidad, servicios externos, almacenamiento, retención, eliminación, derechos, contacto y fecha |
| `/terminos` | Términos y condiciones: uso, responsabilidades, usos prohibidos, propiedad intelectual, eliminación de cuentas, límites de responsabilidad y modificaciones |
| `/soporte` | Contacto, preguntas frecuentes y formulario (nombre, correo, asunto y descripción) con validación y número de caso |
| `/eliminar-cuenta` | Procedimiento, datos que se borran y que se conservan (con su motivo), advertencia y formulario (correo, motivo opcional y confirmación explícita) con diálogo de confirmación y recibo |

Los dos formularios validan con zod y simulan el envío: no crean tickets, no borran usuarios y no envían correos.

### Panel de administración (`/admin`)

- **Ingreso** en `/admin/ingresar` con el login de la API, con paso de verificación en dos pasos si la cuenta lo tiene. Solo entra el rol administrador.
- **Estructura:** sidebar, header con breadcrumb y la sección actual, área de contenido y tema oscuro distinto del sitio público.
- **Dashboard:**
  - 5 indicadores: paraderos activos, paraderos inactivos, pasajeros registrados, solicitudes de parada del mes y líneas activas.
  - Gráfico de líneas: pasajeros nuevos por mes.
  - Dona: paraderos por sector.
  - Barras: paraderos más solicitados.
  - Los gráficos se arman con los datos de la API, con título, ejes, leyenda y tooltip.
- **Paraderos (CRUD):** listado con búsqueda, filtros por sector y estado, orden y paginación (en la URL), ficha de detalle, alta y edición validadas, activar o desactivar, y eliminación.
  - Si un paradero está en un recorrido, la API responde 409 y el panel ofrece desactivarlo en su lugar.
- **Actualización automática:** cada cambio en el catálogo vuelve a pedir el listado y las estadísticas, así que los indicadores y los gráficos se actualizan sin recargar.

El backend tiene 34 paraderos repartidos en los tres sectores (seeder `003-stop-catalog`). Las estadísticas de pasajeros y solicitudes salen de datos demo (`npm run seed:demo-stats`).

### SEO

- **Metadata:** título, descripción y canonical por página (`src/lib/seo.ts`).
- **Redes sociales:** Open Graph y Twitter card, con una imagen generada (`src/app/opengraph-image.tsx`).
- **Archivos estándar:** `sitemap.xml` con las páginas públicas, `robots.txt` que bloquea `/admin`, favicon con el símbolo de VoyBus y `manifest.webmanifest`.
- **Panel sin indexar:** `/admin` lleva `noindex` en la metadata y en la cabecera `X-Robots-Tag`. Es solo para buscadores, no reemplaza la autenticación.
- **Marcado:** HTML semántico, con un `h1` por página, secciones con encabezados y texto alternativo en las imágenes.
- **URLs:** descriptivas y en español.

## Tecnologías

- Next.js 16 (App Router), React 19, TypeScript y Tailwind CSS 4.
- shadcn/ui sobre Radix, con íconos de lucide.
- Animaciones de [React Bits](https://reactbits.dev): Threads, BlurText, SpotlightCard y Magnet.
- Componentes gratuitos de [Skiper UI](https://skiper-ui.com): skiper19 (línea que se dibuja al hacer scroll) y skiper58 (texto con efecto de rodillo).
- Motion para las animaciones. Todas respetan `prefers-reduced-motion`.
- TanStack Query para los datos del panel, react-hook-form y zod para los formularios, y Recharts para los gráficos.
- Vitest y Testing Library para las pruebas, y Playwright para la verificación de punta a punta.

## Estructura

```
src/
  app/
    (public)/          sitio público: landing, privacidad, términos, soporte y eliminación de cuenta
    admin/             panel: ingresar/ y (panel)/ con el dashboard y paraderos/
    sitemap.ts, robots.ts, manifest.ts, opengraph-image.tsx, icon.svg
  components/
    site/              cabecera y pie públicos
    landing/           secciones de la landing
    legal/, forms/     documentos legales y formularios públicos
    admin/             sidebar, header, KPI, gráficos, tabla y diálogos del CRUD
    reactbits/, skiper/, ui/
  content/             FAQ y textos legales
  lib/                 seo, cliente de la API, sesión, reglas puras del panel y esquemas de formularios
  hooks/admin/         consultas y mutaciones del panel
docs/evidencias/       capturas, salidas de pruebas y SEO
```

## Instalación y ejecución

Requiere Node.js 22.12 o superior. El panel necesita el backend en marcha (ver [`../Backend/README.md`](../Backend/README.md)).

```bash
# Backend (http://localhost:3000)
cd Backend
npm install
cp .env.example .env
npm run migrate
npm run seed
npm run seed:demo-stats   # pasajeros y solicitudes demo para los gráficos
npm run dev

# Web (http://localhost:3100)
cd web
npm install
cp .env.example .env.local
npm run dev
```

| Variable | Uso | Ejemplo |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | URL pública: canonical, sitemap y Open Graph | `http://localhost:3100` |
| `NEXT_PUBLIC_API_URL` | API de VoyBus para el panel | `http://localhost:3000/api/v1` |

El puerto de desarrollo es 3100. Para el panel se usa la cuenta de administrador del seed (`ADMIN_SEED_EMAIL`, por defecto `ceo@voybus.cl`, con la clave `ADMIN_SEED_PASSWORD` del `.env` del backend).

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` y `npm start` | Build y servidor de producción |
| `npm run lint` | ESLint |
| `npm run typecheck` | Tipos de rutas y `tsc --noEmit` |
| `npm test` | Vitest |

## Pruebas y evidencias

- **Unitarias y de componentes** (Vitest, 75): esquemas de los formularios, flujo del formulario de eliminación, FAQ y botones de tienda de la landing, metadata, sitemap y robots, y las reglas del panel (filtros, orden, paginación, series de los gráficos y formulario del paradero). La tabla de paraderos y el formulario de alta tienen pruebas de componente.
- **Backend** (Vitest, 558): incluye `tests/adm.paraderos.test.js` con la migración, los endpoints del catálogo y las estadísticas.
- **De punta a punta** con Playwright contra la API real: login (también con clave incorrecta), dashboard, búsqueda, filtros, orden, alta, edición, desactivación, eliminación con 409 y sesión vencida, además de los formularios públicos.

Las evidencias están en [`docs/evidencias/`](docs/evidencias/):

| Carpeta | Contenido |
| --- | --- |
| `landing/` | Landing en escritorio y móvil, diálogo de tienda y menú móvil |
| `app/` | Capturas reales de la app usadas en la landing |
| `formularios/` | Soporte y eliminación de cuenta: errores de validación, confirmación y recibo |
| `admin/` | Recorrido del panel en escritorio y móvil |
| `seo/` | Salida de `robots.txt`, `sitemap.xml`, metadata por página e imagen Open Graph |
| `pruebas/` | Salida de Vitest de la web y del backend |
| `scripts/` | Scripts de Playwright usados para las capturas |

## Despliegue

- **Web:** en Vercel, con Root Directory `web` y las variables `NEXT_PUBLIC_SITE_URL` (dominio de Vercel) y `NEXT_PUBLIC_API_URL` (API pública).
- **Backend:** en un servicio con Node y PostgreSQL. Su `CORS_ORIGIN` debe incluir el dominio de la web.
