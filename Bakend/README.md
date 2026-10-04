# RepDeli - Backend

Backend del proyecto RepDeli (Desarrollo de Soluciones Moviles, UCN). API REST hecha con Node.js, Express, Sequelize y SQLite. La aplicacion arranca desde `src/app.js`, crea un servidor HTTP en `src/server.js` y valida la conexion a la base de datos al cargar `src/config/database.js`.

## Requisitos

- Node.js instalado
- npm instalado

## Instalacion paso a paso

1. Clona o abre el proyecto en tu maquina, dentro de la carpeta del backend (`Bakend`).

2. Instala las dependencias base del proyecto:
```bash
npm install
```
Esto instala automaticamente, segun lo definido en `package.json`:
- `express` — framework del servidor
- `sequelize` — ORM para la base de datos
- `sqlite3` — motor de base de datos
- `bcrypt` — encriptacion de contrasenas
- `jsonwebtoken` — generacion y validacion de sesiones (JWT)
- `cors` — permite peticiones desde el frontend
- `morgan` — registro de peticiones en consola
- `dotenv` — carga de variables de entorno
- `nodemon` — reinicio automatico en desarrollo

3. Si el paso anterior no instala `socket.io` (usado para la ubicacion en tiempo real), instalalo aparte:
```bash
npm install socket.io
```

4. Crea un archivo `.env` en la raiz del proyecto (mismo nivel que `package.json`), con al menos estas variables:
```env
PORT=5000
DB_NAME=repdeli
JWT_SECRET=una_clave_secreta_cualquiera
```

5. Inicia el servidor:
```bash
npm run dev
```

Si todo esta bien, la consola deberia mostrar algo como:

RepDeli backend iniciado
Servidor corriendo en el puerto http://localhost:5000

La primera vez que el servidor arranca correctamente, se crea automaticamente el archivo `src/database/database.sqlite` y se siembran los datos iniciales (roles, usuarios y productos de prueba) mediante `src/database/seedDatabase.js`.

## Usuarios de prueba (sembrados automaticamente)

| Email | Password |
|---|---|
| admin@example.com | password123 |
| diego@example.com | password123 |

## Estructura del proyecto

### Archivos y carpetas raiz

- `.env`: variables de entorno del proyecto (puerto, nombre de base de datos, clave JWT).
- `.gitignore`: archivos y carpetas que Git no debe versionar (incluye `node_modules/`, `.env`, `*.sqlite`).
- `.sequelizerc`: configuracion de rutas para Sequelize CLI (donde busca config, modelos, migraciones y seeders).
- `package.json`: definicion del proyecto, dependencias y scripts (`npm run dev`).

### Carpeta `src/`

- `src/app.js`: punto de entrada de la aplicacion. Crea el servidor e inicia la escucha.
- `src/server.js`: clase principal del servidor. Configura Express, middlewares (`cors`, `morgan`, `express.json`), inicializa las asociaciones entre modelos, siembra la base de datos y monta las rutas bajo `/api`.
- `src/config/database.js`: configura la conexion de Sequelize con SQLite.
- `src/config/config.js`: configuracion usada por Sequelize CLI (para migraciones y seeders).
- `src/controllers/`: logica de cada recurso — `user.js`, `product.js`, `role.js`, `local.js`, `order.js`.
- `src/models/`: modelos de Sequelize. **Ojo:** todos llevan el prefijo `M` en el nombre de archivo — `Muser.js`, `Mrole.js`, `Mproduct.js`, `Mlocal.js`, `Morder.js`.
- `src/models/associations.js`: define las relaciones entre modelos (Role-User, User-Order, Product-Order, Local-Order).
- `src/routes/api.js`: junta todas las sub-rutas y las monta bajo `/api`.
- `src/routes/Api/`: rutas especificas por recurso — `Ruser.js`, `Rrole.js`, `Rproduct.js`, `Rlocal.js`, `Rorder.js`.
- `src/middlewares/auth.js`: middleware `requireAuth`, valida el token JWT y agrega el usuario autenticado a `req.user`.
- `src/database/database.sqlite`: archivo fisico de la base de datos (se genera solo al arrancar el servidor).
- `src/database/seedDatabase.js`: siembra datos iniciales (roles, usuarios, productos) al arrancar.
- `src/database/seeders/`: archivos individuales de siembra (`users.js`, `roles.js`, `products.js`).
- `src/database/migrations/`: migraciones de la base de datos gestionadas por Sequelize CLI.

## Endpoints disponibles

### Usuarios y autenticacion (`/api/user`)

| Metodo | Ruta | Descripcion | Protegida |
|---|---|---|---|
| GET | /api/user | Listar usuarios (sin contrasenas) | No |
| POST | /api/user | Registrar usuario | No |
| POST | /api/user/login | Iniciar sesion | No |
| GET | /api/user/me/preferences | Obtener preferencias (tema, idioma) | Si (requireAuth) |
| PATCH | /api/user/me/preferences | Actualizar preferencias | Si (requireAuth) |

### Roles (`/api/role`)

| Metodo | Ruta | Descripcion |
|---|---|---|
| GET | /api/role | Listar roles |
| POST | /api/role | Crear rol |

### Productos (`/api/products`)

| Metodo | Ruta | Descripcion |
|---|---|---|
| GET | /api/products | Listar productos |
| POST | /api/products | Crear producto |

### Locales (`/api/local`)

| Metodo | Ruta | Descripcion |
|---|---|---|
| GET | /api/local | Listar locales |
| POST | /api/local | Crear local |

### Pedidos (`/api/order`)

| Metodo | Ruta | Descripcion | Protegida |
|---|---|---|---|
| GET | /api/order | Listar mis pedidos | Si (requireAuth) |
| POST | /api/order | Crear pedido | Si (requireAuth) |
| PATCH | /api/order/:id/status | Avanzar estado del pedido | Si (requireAuth) |

## Ubicacion en tiempo real (Socket.IO)

El servidor expone eventos de Socket.IO para simular el seguimiento de un pedido:

- `delivery:subscribe`: el cliente solicita entrar a la sala de simulacion.
- `delivery:subscribed`: el servidor confirma y entrega el estado inicial (datos de la tienda/local).
- `delivery:location:update`: el cliente publica su posicion GPS actual.
- `delivery:location:updated`: el servidor retransmite la posicion a todos los suscriptores de la sala.
- `delivery:unsubscribe`: el cliente abandona la sala.
- `delivery:error`: el servidor informa errores de autenticacion, suscripcion o coordenadas invalidas.

## Rutas utiles si necesitas modificar algo

- Cambiar el puerto o nombre de base de datos: `.env`
- Agregar o modificar un endpoint: `src/controllers/<recurso>.js` y `src/routes/Api/R<recurso>.js`
- Agregar un campo a una tabla: `src/models/M<recurso>.js`, mas una migracion nueva en `src/database/migrations/`
- Cambiar relaciones entre tablas: `src/models/associations.js`
- Cambiar validaciones de sesion/token: `src/middlewares/auth.js`
- Cambiar datos de prueba: `src/database/seeders/`

## Correcciones aplicadas por el equipo sobre la base del ayudante

- `src/routes/api.js`: faltaban los imports de `Router` y de las sub-rutas (`RouterRole`, `RouterUser`, `RouterProduct`); el servidor no arrancaba.
- `src/models/associations.js` y varios controllers: los imports de modelos usaban el nombre sin el prefijo `M` (por ejemplo `./role.js` en vez de `./Mrole.js`), causando errores `ERR_MODULE_NOT_FOUND`.
- `src/database/seedDatabase.js`: el import de la conexion a la base de datos apuntaba a una ruta y nombre incorrectos.
- Migracion inicial de Roles: faltaba `await` en la creacion de la tabla y la referencia a `DataTypes` estaba mal escrita.
- `src/controllers/user.js`, funcion `loginUser`: los mensajes de error distinguian entre "usuario no encontrado" y "contrasena incorrecta", lo que permite deducir que emails existen en el sistema. Se unificaron a un mensaje generico.
- `src/controllers/user.js`, funcion `getUsers`: devolvia la contrasena encriptada de cada usuario en la respuesta. Se corrigio para excluirla.
- Falta instalar `socket.io` de forma explicita en algunas instalaciones limpias del proyecto.

## Estado actual del proyecto

- Servidor Express funcionando, con conexion a SQLite y seeding automatico.
- Modulo de Acceso y Cuentas: registro, login, preferencias (protegidas con JWT).
- Modulo de Productos: listado y creacion.
- Modulo de Pedidos: creacion (con validacion de stock y transaccion), listado y cambio de estado.
- Simulacion de ubicacion en tiempo real via Socket.IO.

Pendiente: cancelacion de pedidos, metodo de pago y datos de contacto en la creacion del pedido, verificacion del estado de cuenta (activo/suspendido) en el login.