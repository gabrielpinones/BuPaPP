# RepDeli - Frontend

Aplicacion movil desarrollada con Expo, React Native y Expo Router para el proyecto RepDeli (Desarrollo de Soluciones Moviles, UCN). Permite iniciar sesion, ver el catalogo de productos, realizar pedidos y simular el seguimiento de entrega en un mapa en tiempo real.

## Tecnologias

- Expo / React Native
- Expo Router (navegacion por archivos)
- Context API (autenticacion, tema, idioma)
- Axios (consumo de API)
- Socket.IO Client (ubicacion en tiempo real)
- Leaflet (mapa en version web) / react-native-maps (mapa en mobile)

## Requisitos previos

- Node.js instalado
- El backend de RepDeli debe estar corriendo (ver su propio README, carpeta `Bakend`)

## Instalacion

1. Clonar el repositorio
```bash
git clone <url del repositorio>
cd <carpeta del frontend>
```

2. Instalar dependencias
```bash
npm install
```

## Configuracion

El proyecto detecta automaticamente la URL del backend segun la plataforma (web, Android, dispositivo fisico), pero puedes forzarla creando un archivo `.env` en la raiz del proyecto:

```env
EXPO_PUBLIC_API_URL=http://localhost:5000/api
EXPO_PUBLIC_SOCKET_URL=http://localhost:5000
```

Para Android Emulator:
```env
EXPO_PUBLIC_API_URL=http://10.0.2.2:5000/api
EXPO_PUBLIC_SOCKET_URL=http://10.0.2.2:5000
```

Para celular fisico con Expo Go, usa la IP local del computador:
```env
EXPO_PUBLIC_API_URL=http://TU_IP_WIFI:5000/api
EXPO_PUBLIC_SOCKET_URL=http://TU_IP_WIFI:5000
```

**Importante:** el puerto del backend es **5000**, no 8000. Despues de cambiar variables de entorno, reinicia Expo (`npx expo start -c`).

## Como ejecutar

Con el backend ya corriendo, en otra terminal:

```bash
npm start
```

Otras opciones:
```bash
npm run web       # abre directo en navegador
npm run android
npm run ios
```

## Usuarios de prueba

El backend siembra estos usuarios al iniciar:

| Email | Password | Rol |
|---|---|---|
| admin@example.com | password123 | roleId 2 |
| diego@example.com | password123 | roleId 1 |

## Estructura del proyecto
```
app/
├── _layout.js # layout raiz, provee AuthContext
├── index.js # redireccion inicial segun sesion
├── auth/
│ └── login.js # pantalla de login
├── home/
│ └── home.js # catalogo de productos, pedidos, preferencias
└── prueba.js # pantalla de simulacion de mapa/delivery
src/
├── components/ # componentes reutilizables (AppButton, FormField, ProductCard, etc.)
├── context/
│ └── AuthContext.js # estado global de sesion, tema e idioma
├── hooks/ # hooks personalizados (useAuth, useProducts)
├── services/ # llamadas a la API (login, products, orders, userPreferences, locationSocket, api)
├── theme/
│ └── index.js # paleta de colores, spacing, tipografia, traducciones
└── constants/
└── config.js # configuracion de URLs de API y socket
```

## Flujo de autenticacion y navegacion

- `app/index.js` redirige a `/auth/login` (sin sesion) o `/home/home` (con sesion activa).
- Las rutas siguen la estructura real de carpetas: la pantalla de login vive en `app/auth/login.js`, por lo que su ruta es `/auth/login`, no `/login`. Lo mismo aplica a `home`.

## Endpoints usados del backend

### Autenticacion y cuenta
| Metodo | Ruta | Descripcion |
|---|---|---|
| POST | /api/user | Registro de usuario |
| POST | /api/user/login | Inicio de sesion |
| GET | /api/user/me/preferences | Obtener preferencias (tema, idioma) |
| PATCH | /api/user/me/preferences | Actualizar preferencias |

### Catalogo
| Metodo | Ruta | Descripcion |
|---|---|---|
| GET | /api/products | Listar productos |
| POST | /api/products | Crear producto |

### Pedidos
| Metodo | Ruta | Descripcion |
|---|---|---|
| GET | /api/order | Listar mis pedidos |
| POST | /api/order | Crear pedido |
| PATCH | /api/order/:id/status | Avanzar estado del pedido |

### Ubicacion en tiempo real (Socket.IO)

- `delivery:subscribe`: solicita entrar a la sala de simulacion.
- `delivery:subscribed`: confirma la suscripcion y entrega el estado inicial (tienda).
- `delivery:location:update`: publica la posicion obtenida por el GPS.
- `delivery:location:updated`: notifica la posicion a todos los suscriptores.
- `delivery:unsubscribe`: abandona la sala.
- `delivery:error`: informa errores de autenticacion, suscripcion o coordenadas.

## Mapas por plataforma

- **Mobile**: `react-native-maps`, funciona nativo en Android/iOS (`LiveLocationMap.native.js`).
- **Web**: Leaflet con tiles de OpenStreetMap, ya que `react-native-maps` no funciona en navegador (`LiveLocationMap.web.js`).

## Cambios y correcciones realizadas por el equipo

Sobre la base entregada por el ayudante, se corrigieron los siguientes puntos:

- Puerto del backend corregido de 8000 a 5000 en `constants/config.js`.
- Correccion de imports de modelos en el backend (prefijo `M` faltante: `Muser.js`, `Mrole.js`, `Mlocal.js`, `Morder.js`, `Mproduct.js`).
- Correccion de `routes/api.js` (imports de Router y sub-rutas faltantes).
- Correccion de `seedDatabase.js` (import de la conexion a base de datos).
- Correccion de migracion inicial (`await` faltante y referencia a `DataTypes`).
- Unificacion de mensajes de error en login para no revelar si el email existe o la contrasena es incorrecta.
- Correccion de fuga de contrasenas encriptadas en el listado de usuarios (`GET /api/user`).
- Correccion del nombre de archivo `FormField.js` (tenia un typo: `FromField.js`).
- Correccion de rutas de navegacion en `index.js` y `login.js` para que coincidan con la estructura real de carpetas (`/auth/login`, `/home/home`).
- Correccion de renderizado del mapa web (atributo `integrity` desactualizado bloqueaba la carga del CSS de Leaflet; se agrego `invalidateSize()` para corregir el mapa "cortado en bloques").
- Aplicacion de paleta de colores propia del equipo en `theme/index.js`.

## Limitaciones conocidas

- La navegacion con el boton "atras" del navegador puede generar errores junto con las redirecciones de autenticacion; se recomienda usar siempre los botones de navegacion dentro de la app.
- La verificacion de estado de cuenta (activo/suspendido/sin confirmar) del backend aun no se aplica en el login.