# VoyBus · Diagramas de la Entrega I

Versión corregida según la auditoría y actualizada el 13 de octubre de 2026 con las respuestas del CEO y el documento «Decisiones de requerimientos para el backend». Cada diagrama va en su propia sección y se puede copiar por separado. La numeración sigue los puntos de la pauta.

> «VoyBus» es el nombre del curso. Reemplácenlo por el nombre que definan (ERS 3.2).

## Respuestas del CEO que afectan a los diagramas

| Consulta | Respuesta | Efecto |
|---|---|---|
| C41 · Tiempo estimado de llegada | Queda fuera de esta etapa | Ninguno |
| C46 · Ubicación del pasajero al vincularse | **No.** Solo QR o código manual, verificando que haya un viaje en curso | Sin distancia máxima pasajero–vehículo; R7 sin validación de cercanía |
| C48 · Cancelar solicitud | Solo mientras está ENVIADA | Caso de uso nuevo, `StopRequest.cancel()`, motivo `CANCELLED_BY_PASSENGER` y paso en la secuencia |
| C59 · Estado del vehículo | Confirmado | Ya reflejado en `Vehicle.changeStatus` y en los casos de uso de ambos roles |
| C60 · Fuera de servicio con viaje en curso | Confirmado | `TripEndReason.VEHICLE_OUT_OF_SERVICE`, `Admin.cancelTrip` y caso de uso «Cancelar viaje» |
| C61 · Incidencias | **Con cambio:** el conductor avisa de inmediato al admin y el admin escala a los otros conductores del recorrido | `Admin.notifyDriversOfIncident`, `incidents.drivers_notified_at` y casos de uso de escalamiento |
| C68 · Recorridos | Confirmado: ida y vuelta, sin circulares | `UNIQUE (line_id, direction)` y cardinalidad 1..2 |
| C79 · Ubicación del conductor | Confirmado: solo con un viaje en curso | Ya reflejado (`Compartir ubicación GPS` va incluido en `Iniciar viaje`) |

## Cómo verlos en VS Codium

| Diagramas | Extensión (Open VSX) | Configuración |
|---|---|---|
| Arquitectura, secuencia, clases, base de datos y riesgos (Mermaid) | Markdown Preview Mermaid Support (`bierner.markdown-mermaid`) | Ninguna |
| Casos de uso (PlantUML) | PlantUML (`jebbs.plantuml`) | Ver abajo |

Abran la vista previa del Markdown (`Ctrl+Shift+V`, o `Ctrl+K V` para verla al lado). Los diagramas grandes muestran controles de zoom al pasar el mouse. La arquitectura y la base de datos piden el layout ELK; si el visor no lo soporta, Mermaid usa el layout normal.

Para PlantUML, agreguen a `settings.json`:

```json
"plantuml.render": "PlantUMLServer",
"plantuml.server": "https://www.plantuml.com/plantuml"
```

El servidor público recibe el código del diagrama. Si prefieren no enviarlo afuera, levanten uno local con `docker run -d -p 8080:8080 plantuml/plantuml-server:jetty` y usen `http://localhost:8080`. El render `Local` también sirve, pero necesita Java y Graphviz.

---

## 2. Arquitectura

### 2.1 Componentes y tecnologías

```mermaid
---
config:
  layout: elk
  flowchart:
    wrappingWidth: 400
---
flowchart TB
    U1(["Pasajero<br/>registrado o invitado"])
    U2(["Conductor"])
    U3(["Administrador"])

    subgraph CLI["Cliente · frontendmobile/"]
        APP["App móvil iOS / Android<br/>React Native + Expo · TypeScript<br/>Expo Router: un flujo por rol<br/><br/>Mapa: react-native-maps<br/>GPS: expo-location + TaskManager<br/>QR: expo-camera<br/>Avisos: expo-notifications<br/>Token JWT: expo-secure-store<br/>Caché offline: expo-sqlite"]
    end

    subgraph SRV["Servidor · backend/"]
        REST["API REST · Node.js + Express<br/>/api/v1 y /api/v1/admin<br/>Swagger (OpenAPI)"]
        WS["Tiempo real · Socket.IO<br/>salas line, trip y admin"]
        JOB["Tareas programadas · node-cron<br/>atrasos · GPS atrasado o perdido<br/>cierre en terminal · turnos no realizados<br/>retención de avisos"]
        MW["Middlewares<br/>JWT (jti en sessions) y permisos por rol<br/>zod · helmet · rate-limit · winston"]
        SVC["Servicios por módulo<br/>cuentas · red · viajes y paradas<br/>turnos y vehículos · admin · avisos"]
        RP["RoutingProvider<br/>trazado al guardar un recorrido"]
        PUSH["Push · SDK de Expo<br/>push_tokens"]
        ORM["Sequelize (ORM)<br/>modelos · migraciones · seeders"]
        UP[("uploads/<br/>fotos de perfil e incidencias")]
        REST --> MW
        WS --> MW
        MW --> SVC
        JOB --> SVC
        SVC --> ORM
        SVC --> UP
        SVC --> RP
        SVC --> PUSH
    end

    subgraph PER["Persistencia"]
        SQL[("SQLite<br/>desarrollo")]
        PG[("PostgreSQL<br/>producción")]
    end

    subgraph EXT["Servicios externos"]
        SMTP["Correo SMTP · nodemailer<br/>Mailpit en desarrollo"]
        SMS["SMS · proveedor simulado<br/>el código va al log del servidor"]
        IDP["Google Sign-In<br/>validación del id_token"]
        ORS["OpenRouteService<br/>trazado de recorridos"]
        EXPO["Expo Push Service<br/>entrega el push a la app<br/>(FCM y APNs)"]
    end

    U1 & U2 & U3 --> APP
    APP -->|"HTTPS · JSON · lotes de GPS"| REST
    APP <-->|"WebSocket"| WS
    ORM --> SQL
    ORM -.->|"cambio de dialecto"| PG
    SVC --> SMTP
    SVC --> SMS
    SVC --> IDP
    RP --> ORS
    PUSH --> EXPO

    classDef futuro stroke-dasharray: 5 5
    class PG,SMS futuro
```

- **Una sola app con flujos por rol** (ERS 1.3, C01). El administrador opera dentro de la misma app y no hay panel web. Las rutas de administración van bajo `/api/v1/admin` y exigen rol ADMIN.
- **Dos canales.** REST para las operaciones y para el GPS del conductor: `POST /driver/trips/:id/locations`, en lotes, funciona con la app en segundo plano. El servidor detecta los paraderos, guarda solo la última posición y la difunde por Socket.IO a las salas `line:{id}`, `trip:{id}` y `admin`. Eso cubre la posición de vehículos (RED-03\*, ADM-04), las alertas de parada (VEH-02), el estado de la solicitud (VIA-03) y los avisos (NTF). Al reconectar, el cliente pide el estado actual por REST.
- **SQLite solo en desarrollo.** Con modo WAL y claves foráneas activas. Sequelize permite pasar a PostgreSQL cambiando el dialecto (RNF-08). Con varias instancias del backend, Socket.IO necesita un adaptador compartido (por ejemplo, Redis).
- **Servicios externos acotados.** El inicio de sesión social es solo con Google (Apple sale, C11). OpenRouteService calcula el trazado cuando se guarda un recorrido y no se consulta en cada viaje. Expo Push Service entrega los avisos con la app cerrada. El correo usa nodemailer y el SMS está simulado en desarrollo.
- **Expo Go no alcanza para todo.** La ubicación en segundo plano y el push en Android (desde el SDK 53) requieren un development build con credenciales FCM. Si el push no se logra, los avisos siguen dentro de la app (tabla `notifications` y Socket.IO).

\* En el ERS aparece duplicado como RED-02.

### 2.2 Flujo en tiempo real: solicitud de parada

```mermaid
sequenceDiagram
    autonumber
    actor P as Pasajero
    participant API as API REST
    participant RT as Socket.IO
    participant DB as Sequelize + SQLite
    actor C as Conductor

    Note over API,C: Viaje en curso: la app del conductor envía lotes de posiciones cada 5 s o 10 m
    C->>API: POST /driver/trips/:id/locations (lote con la hora de cada posición)
    API->>DB: descarta lecturas con precisión peor que 50 m, guarda la última posición y marca los paraderos superados
    API->>RT: publica vehicle:position
    RT-->>P: vehicle:position (sala line)

    P->>API: POST /links (código o QR del vehículo)
    API->>DB: valida que haya un viaje en curso y crea Linkage
    API-->>P: 201 + paraderos aún no superados
    P->>RT: se une a la sala del viaje
    P->>API: POST /links/:id/stop-requests (stopId) con Idempotency-Key
    API->>DB: rechaza si el paradero ya fue superado o si es el siguiente y el vehículo está a menos de 150 m
    API->>DB: crea StopRequest en ENVIADA (o PRÓXIMA si ya es el siguiente)
    API->>RT: publica stop:requested
    RT-->>C: stop:requested (paradero + contador)
    Note right of C: Aviso visual y sonoro, sin bloquear la vista
    API-->>P: 201 solicitud enviada

    opt El pasajero cancela mientras la solicitud sigue en ENVIADA
        P->>API: POST /links/:id/stop-requests/:requestId/cancel
        API->>DB: cierra la solicitud (cancelada por el pasajero)
        API->>RT: publica stop:cancelled
        RT-->>C: baja el contador del paradero
    end

    loop Cada lote de posiciones
        C->>API: POST /driver/trips/:id/locations
        API->>DB: marca los paraderos como superados o sin registro
        alt El destino es el siguiente paradero
            API->>RT: publica request:status
            RT-->>P: request:status = PRÓXIMA
        else Superó el paradero o terminó el viaje
            API->>RT: publica request:status
            RT-->>P: request:status = CERRADA + motivo
            RT-->>C: quita el paradero de los pendientes
        end
    end

    Note over P,API: Al reconectar, el cliente pide el estado actual por REST
```

---

## 5. Diagrama de clases (backend)

```mermaid
classDiagram
    direction TB

    %% ---------- Cuentas ----------
    class User {
        <<abstract>>
        +Integer id
        +String name
        +String alias
        -String aliasNormalized
        +String email
        +String phone
        +String passwordHash
        +AuthProvider authProvider
        +String providerUserId
        +String photoUrl
        +Role role
        +AccountStatus status
        +DateTime verifiedAt
        +Boolean twoFactorEnabled
        -String twoFactorSecret
        +Integer failedLoginAttempts
        +DateTime lockedUntil
        +DateTime termsAcceptedAt
        +login()
        +logout()
        +resetPassword()
        +changePassword()
        +enableTwoFactor()
    }
    class Session {
        +String jti
        +DateTime expiresAt
        +DateTime revokedAt
        +revoke()
    }
    class Preference {
        +String language
        +Theme theme
        +JSON notificationsByType
        +update()
    }
    class VerificationToken {
        +TokenType type
        +Channel channel
        +String tokenHash
        +String pendingValue
        +Integer attempts
        +DateTime expiresAt
        +DateTime usedAt
    }
    class PushToken {
        +String token
        +Platform platform
        +DateTime lastSeenAt
    }
    class Passenger {
        +register()$
        +updateProfile()
        +addFavorite()
        +removeFavorite()
        +viewHistory()
    }
    class Driver {
        +String rut
        +startShift(Shift)
        +endShift(Shift)
        +startTrip(Trip)
        +endTrip(Trip, TripEndReason)
        +reportIncident()
        +justifyDelay(Shift, String)
    }
    class Admin {
        +manageNetwork()
        +manageDrivers()
        +manageVehicles()
        +assignShift()
        +cancelTrip(Trip)
        +setTolerance(Integer)
        +monitorOperation()
        +reviewIncident(Incident)
        +notifyDriversOfIncident(Incident)
        +notifyPassengersOfIncident(Incident)
        +reviewUnregisteredStops(Trip)
        +resetTwoFactor(User)
        +disableAccount(User)
    }
    class GuestSession {
        +UUID id
        +DateTime createdAt
        +DateTime lastSeenAt
        +DateTime expiresAt
    }

    %% ---------- Red de transporte ----------
    class Line {
        +Integer id
        +String code
        +String name
        +String color
        +LineStatus status
        +String statusReason
        +DateTime expectedResumeAt
        -String searchText
        +suspend(String, DateTime)
        +reactivate()
        +deactivate()
    }
    class Route {
        +Integer id
        +Direction direction
        +JSON geometry
        +Integer distanceM
        +Integer estimatedDurationS
        +GeometryStatus geometryStatus
        +Boolean isActive
        +recalculateGeometry()
    }
    class RouteSchedule {
        +Integer dayOfWeek
        +Time startTime
        +Time endTime
    }
    class Stop {
        +Integer id
        +String code
        +String name
        +Float latitude
        +Float longitude
        +Boolean isActive
        -String searchText
    }
    class RouteStop {
        +Integer stopOrder
    }

    %% ---------- Operación ----------
    class Vehicle {
        +Integer id
        +String identifier
        +String licensePlate
        +String linkCode
        +Integer capacity
        +VehicleStatus status
        +Boolean isEnabled
        +changeStatus(VehicleStatus, String, User)
        +regenerateLinkCode()
    }
    class VehicleStatusChange {
        +VehicleStatus fromStatus
        +VehicleStatus toStatus
        +String reason
        +DateTime changedAt
    }
    class Shift {
        +Integer id
        +DateTime scheduledStart
        +DateTime scheduledEnd
        +DateTime actualStart
        +DateTime actualEnd
        +ShiftStatus status
        +Integer startDelayMin
        +Boolean endedEarly
        +String justification
        +start()
        +finish()
        +isLate(Integer toleranceMinutes) Boolean
    }
    class Trip {
        +Integer id
        +Integer sequence
        +DateTime scheduledStart
        +DateTime actualStart
        +DateTime actualEnd
        +TripStatus status
        +TripEndReason endReason
        +TripCancelReason cancelReason
        +String reasonNote
        +Integer startDelayMin
        +DateTime arrivedTerminalAt
        +JSON routeGeometry
        +Float lastLatitude
        +Float lastLongitude
        +DateTime lastLocationAt
        +start()
        +finish(TripEndReason, String)
        +cancel(TripCancelReason, String)
        +updateLocation(Float, Float)
        +isLocationStale(Integer seconds) Boolean
    }
    class TripStop {
        +Integer stopOrder
        +PassStatus passStatus
        +DateTime passedAt
        +DateTime reviewedAt
    }
    class TripDeviation {
        +DateTime startedAt
        +DateTime endedAt
        +Integer maxDistanceM
    }
    class Incident {
        +Integer id
        +IncidentType type
        +Severity severity
        +String description
        +String photoUrl
        +IncidentStatus status
        +String adminNote
        +DateTime reportedAt
        +DateTime reviewedAt
        +DateTime resolvedAt
        +DateTime driversNotifiedAt
        +DateTime passengersNotifiedAt
    }
    class OperationSettings {
        +Integer toleranceMinutes
        +Integer staleLocationSeconds
        +Integer lostLocationSeconds
        +Integer stopPassRadiusM
        +Integer minRequestDistanceM
    }

    %% ---------- Viaje y solicitud de parada ----------
    class Linkage {
        +Integer id
        +LinkMethod method
        +DateTime linkedAt
        +DateTime unlinkedAt
        +LinkEndReason endReason
        +unlink()
    }
    class StopRequest {
        +Integer id
        +RequestStatus status
        +CloseReason closeReason
        +String idempotencyKey
        +DateTime requestedAt
        +DateTime closedAt
        +cancel()
    }

    %% ---------- Avisos ----------
    class Notification {
        +Integer id
        +NotificationType type
        +String message
        +JSON payload
        +String relatedType
        +Integer relatedId
        +String dedupKey
        +DateTime createdAt
        +DateTime readAt
        +markAsRead()
        +remove()
    }

    %% Cuentas
    User <|-- Passenger
    User <|-- Driver
    User <|-- Admin
    User "1" *-- "1" Preference : preferencias
    User "1" *-- "0..*" VerificationToken : tokens
    User "1" *-- "0..*" Session : sesiones
    PushToken "0..*" --> "0..1" User : usuario
    PushToken "0..*" --> "0..1" GuestSession : invitado
    Passenger "0..*" --> "0..*" Line : favoritas
    Passenger "0..*" --> "0..*" Stop : favoritos

    %% Red
    Line "1" *-- "1..2" Route : recorridos
    Route "1" *-- "0..7" RouteSchedule : horarios
    Route "1" *-- "2..50" RouteStop : paraderos ordenados
    RouteStop "0..*" --> "1" Stop

    %% Operación
    Admin "1" --> "0..*" Shift : crea
    Driver "1" --> "0..*" Shift : cumple
    Vehicle "1" --> "0..*" Shift : asignado a
    Shift "1" *-- "1..*" Trip : viajes ordenados
    Trip "0..*" --> "1" Route : recorre
    Trip "1" *-- "2..50" TripStop : copia del recorrido
    Trip "1" *-- "0..*" TripDeviation : desvíos
    TripStop "0..*" --> "1" Stop
    TripStop "0..*" --> "0..1" Admin : revisado por
    Vehicle "1" *-- "0..*" VehicleStatusChange : historial
    VehicleStatusChange "0..*" --> "1" User : responsable
    VehicleStatusChange "0..*" --> "0..1" Shift : durante
    Driver "1" --> "0..*" Incident : reporta
    Incident "0..*" --> "1" Vehicle : afecta
    Incident "0..*" --> "0..1" Trip : ocurre en
    Incident "0..*" --> "0..1" Admin : revisada por
    OperationSettings "0..*" --> "0..1" Admin : actualizada por

    %% Viaje
    Linkage "0..*" --> "0..1" Passenger : pasajero
    Linkage "0..*" --> "0..1" GuestSession : invitado
    Linkage "0..*" --> "1" Trip : viaje
    Linkage "1" *-- "0..*" StopRequest : solicitudes
    StopRequest "0..*" --> "1" Stop : destino

    %% Avisos
    Notification "0..*" --> "0..1" User : destinatario
    Notification "0..*" --> "0..1" GuestSession : destinatario

    note for Linkage "Exactamente uno: Passenger o GuestSession"
    note for Notification "relatedType + relatedId: viaje, línea, turno, vehículo o incidencia"
    note for Route "Hasta 2 por línea (ida y vuelta), sin recorridos circulares (C68)"
    note for Incident "El conductor avisa al admin; el admin escala a otros conductores y a pasajeros (C61)"
```

**Cambios respecto de la versión anterior** (aplican el documento de decisiones; el CEO rechazó validar la ubicación del pasajero, C46, así que eso no está)

- **Tablas nuevas:** `Session` (C15, C16), `PushToken` (C02), `RouteSchedule` (C36) y `TripDeviation` (C78).
- **Cuentas:** `User.aliasNormalized` (C23) y `authProvider` sin APPLE (C11). `Preference` sin `shareActivity` y con idioma fijo en español (C27, C28). `VerificationToken` con tipo ACCOUNT_ACTIVATION, canal e intentos (C07, C12, C20). `GuestSession` sin `deviceId` y con `expiresAt` (C06).
- **Red:** `Line` con motivo y fecha estimada de reanudación (C37) y texto de búsqueda (C38). `Route` guarda geometría, distancia, duración y estado del cálculo (C35); son de 1 a 2 por línea y sin circulares (C68), y sus horarios pasan a `RouteSchedule`. `Stop` con texto de búsqueda.
- **Vehículos y conductores:** `Vehicle.linkCode`, regenerable, para el QR (C45). `Driver.rut` reemplaza a `identifier` (C72).
- **Turnos y viajes:** `Shift` con estado NOT_PERFORMED, atraso y término anticipado (C62, C64). `Trip` con motivo de término y de cancelación, atraso, llegada al terminal y geometría copiada al iniciar (C55, C62, C65). `TripStop` con estado de paso y revisión del admin para los paraderos sin registro (C03).
- **Solicitud de parada:** `StopRequest` con los motivos de cierre de C52 e `idempotencyKey` (C50). `cancel()` solo funciona en ENVIADA (C48).
- **Incidencias (C61, C73):** gravedad, foto, nota del admin y fechas de resolución y de aviso. Según el CEO, el conductor avisa de inmediato al admin y el admin decide escalar a los otros conductores del recorrido y a los pasajeros. Por eso `Admin` tiene `notifyDriversOfIncident` y `notifyPassengersOfIncident`, y la incidencia guarda cuándo se avisó a cada grupo.
- **Parámetros:** `OperationSettings` suma pérdida de ubicación, radio de paso y distancia mínima para pedir parada (C04, C49, C51). No tiene distancia máxima pasajero–vehículo (C46).
- **Avisos:** `Notification` suma FAVORITE_LINE_REACTIVATED y TRIP_CANCELLED, y el usuario puede borrarlos (C81, C82).
- **Cuentas del admin (C13, C26):** `resetTwoFactor` y `disableAccount`.
- **Supuesto (no está en el documento de decisiones):** `Trip.reasonNote` guarda la explicación libre cuando el conductor finaliza antes del último paradero (C55) o el admin cancela.

**Enumeraciones** (\* = valores propuestos al aplicar las decisiones; el documento nombra la columna pero no los lista, así que se pueden cambiar)

| Enumeración | Valores |
|---|---|
| `Role` | PASSENGER · DRIVER · ADMIN (el JWT del invitado usa además GUEST) |
| `AuthProvider` | EMAIL · PHONE · GOOGLE |
| `AccountStatus` | ACTIVE · DISABLED |
| `Theme` | LIGHT · DARK · AUTO |
| `TokenType` | EMAIL_VERIFICATION · PHONE_VERIFICATION · PASSWORD_RESET · EMAIL_CHANGE · ACCOUNT_ACTIVATION |
| `Channel` | EMAIL · SMS |
| `Platform` \* | ANDROID · IOS |
| `LineStatus` | ACTIVE · SUSPENDED · INACTIVE |
| `Direction` | OUTBOUND (ida) · INBOUND (vuelta) |
| `GeometryStatus` \* | PENDING · READY · FAILED |
| `VehicleStatus` | OPERATIONAL · OPERATIONAL_WITH_OBSERVATIONS · MAINTENANCE · OUT_OF_SERVICE |
| `ShiftStatus` | SCHEDULED · IN_PROGRESS · FINISHED · CANCELLED · NOT_PERFORMED (no realizado) |
| `TripStatus` | SCHEDULED · IN_PROGRESS · FINISHED · CANCELLED |
| `TripEndReason` \* | TERMINAL_REACHED · EARLY_FINISH · VEHICLE_OUT_OF_SERVICE · AUTO_CLOSED |
| `TripCancelReason` \* | ADMIN · NOT_PERFORMED · FORCED_DEACTIVATION |
| `PassStatus` | PENDING (pendiente) · PASSED (superado) · UNREGISTERED (sin registro) |
| `LinkMethod` | QR · CODE |
| `LinkEndReason` | UNLINKED · TRIP_FINISHED · TRIP_CANCELLED \* |
| `RequestStatus` | SENT (enviada) · NEXT (próxima) · CLOSED (cerrada) |
| `CloseReason` | STOP_PASSED · TRIP_FINISHED · TRIP_CANCELLED · UNLINKED · CANCELLED_BY_PASSENGER · UNREGISTERED_PASS |
| `IncidentType` | VEHICLE · ROUTE |
| `Severity` | LOW · MEDIUM · HIGH |
| `IncidentStatus` | OPEN · REVIEWED · RESOLVED |
| `NotificationType` | STOP_NEXT · TRIP_ENDED_EARLY · TRIP_CANCELLED · ROUTE_INCIDENT · FAVORITE_LINE_SUSPENDED · FAVORITE_LINE_REACTIVATED · SHIFT_UPCOMING · ASSIGNMENT_CHANGED · GPS_LOST · VEHICLE_STATUS_CHANGED · SHIFT_NOT_STARTED · NEW_INCIDENT · VEHICLE_OUT_OF_SERVICE · LOCATION_STALE |

Los identificadores van en inglés en el código y la interfaz los muestra en español.

---

## 6. Diagrama de casos de uso

```plantuml
@startuml casos-de-uso-voybus
left to right direction
skinparam shadowing false
skinparam packageStyle rectangle
skinparam usecase {
  BackgroundColor #FFFFFF
  BorderColor #555555
}
skinparam package {
  BorderColor #9E9E9E
}

actor "Invitado" as INV
actor "Pasajero\nregistrado" as PAS
actor "Usuario con cuenta" as USR <<abstracto>>
actor "Conductor" as CON
actor "Administrador" as ADM

rectangle "VoyBus" {
  package "Red de transporte" {
    usecase "Consultar líneas\ny recorridos" as UC_LIN
    usecase "Consultar paraderos" as UC_PAR
    usecase "Ver vehículos\nen el mapa" as UC_VEH
  }
  package "Viaje y solicitud de parada" {
    usecase "Vincularse a\nun vehículo" as UC_VIN
    usecase "Escanear QR" as UC_QR
    usecase "Ingresar código\ndel vehículo" as UC_COD
    usecase "Desvincularse" as UC_DES
    usecase "Solicitar parada" as UC_SOL
    usecase "Seleccionar paradero\nde destino" as UC_DST
    usecase "Seguir estado\nde la solicitud" as UC_SEG
    usecase "Cancelar solicitud\nde parada" as UC_CAN
  }
  package "Acceso y cuentas" {
    usecase "Registrarse" as UC_REG
    usecase "Verificar correo\no teléfono" as UC_VER
    usecase "Iniciar sesión" as UC_LOG
    usecase "Ingresar código 2FA" as UC_2FA
    usecase "Cerrar sesión" as UC_OUT
    usecase "Recuperar contraseña" as UC_REC
    usecase "Cambiar contraseña" as UC_PWD
    usecase "Activar verificación\nen dos pasos" as UC_A2F
    usecase "Configurar\npreferencias" as UC_PRF
    usecase "Configurar perfil" as UC_PER
    usecase "Gestionar favoritos" as UC_FAV
    usecase "Consultar historial" as UC_HIS
    usecase "Activar cuenta\nde conductor" as UC_ACT
  }
  package "Notificaciones" {
    usecase "Consultar avisos" as UC_AVI
  }
  package "Conductor, turnos y vehículos" {
    usecase "Consultar turnos\nasignados" as UC_TUR
    usecase "Justificar atraso" as UC_JUS
    usecase "Iniciar turno" as UC_ITU
    usecase "Finalizar turno" as UC_FTU
    usecase "Registrar estado\ndel vehículo" as UC_EST
    usecase "Iniciar viaje" as UC_IVI
    usecase "Compartir\nubicación GPS" as UC_GPS
    usecase "Finalizar viaje" as UC_FVI
    usecase "Ver alertas\nde parada" as UC_ALE
    usecase "Registrar incidencia" as UC_INC
  }
  package "Administración" {
    usecase "Gestionar líneas,\nrecorridos y paraderos" as UC_GRD
    usecase "Gestionar conductores" as UC_GCO
    usecase "Gestionar vehículos" as UC_GVE
    usecase "Actualizar estado\ndel vehículo" as UC_AEV
    usecase "Revisar incidencias" as UC_RIN
    usecase "Gestionar turnos" as UC_GTU
    usecase "Definir margen\nde tolerancia" as UC_TOL
    usecase "Monitorear operación" as UC_MON
    usecase "Revisar paraderos\nsin registro" as UC_RPS
    usecase "Cancelar viaje" as UC_CVI
    usecase "Avisar incidencia a\nconductores del recorrido" as UC_AIC
    usecase "Avisar incidencia\na pasajeros" as UC_AIP
    usecase "Restablecer 2FA\nde un usuario" as UC_R2F
    usecase "Deshabilitar cuenta" as UC_DCU
  }
}

INV <|-- PAS
USR <|-- PAS
USR <|-- CON
USR <|-- ADM

INV -- UC_LIN
INV -- UC_PAR
INV -- UC_VEH
INV -- UC_VIN
INV -- UC_DES
INV -- UC_SOL
INV -- UC_SEG
INV -- UC_CAN
INV -- UC_REG
INV -- UC_AVI

PAS -- UC_PER
PAS -- UC_FAV
PAS -- UC_HIS

USR -- UC_LOG
USR -- UC_OUT
USR -- UC_REC
USR -- UC_PWD
USR -- UC_A2F
USR -- UC_PRF
USR -- UC_AVI

CON -- UC_TUR
CON -- UC_ITU
CON -- UC_FTU
CON -- UC_IVI
CON -- UC_FVI
CON -- UC_ALE
CON -- UC_INC
CON -- UC_ACT

ADM -- UC_GRD
ADM -- UC_GCO
ADM -- UC_GVE
ADM -- UC_AEV
ADM -- UC_RIN
ADM -- UC_GTU
ADM -- UC_TOL
ADM -- UC_MON
ADM -- UC_RPS
ADM -- UC_R2F
ADM -- UC_DCU

UC_REG ..> UC_VER : <<include>>
UC_LOG <.. UC_2FA : <<extend>>
UC_SOL ..> UC_DST : <<include>>
UC_VIN <|-- UC_QR
UC_VIN <|-- UC_COD
UC_ITU ..> UC_EST : <<include>>
UC_FTU ..> UC_EST : <<include>>
UC_IVI ..> UC_GPS : <<include>>
UC_TUR <.. UC_JUS : <<extend>>
UC_RIN <.. UC_AIC : <<extend>>
UC_RIN <.. UC_AIP : <<extend>>
UC_RIN <.. UC_CVI : <<extend>>
UC_GTU <.. UC_CVI : <<extend>>
@enduml
```

<details>
<summary>Vista estática (si no tienen la extensión PlantUML)</summary>

![Casos de uso](https://www.plantuml.com/plantuml/svg/XLRDRjiu4BxhAOZijSaXm1vs4GHLPTbLaDYkP6il1ee9DNROogH1KjxrTlD0U-XXqKV8Yor8_L5Kd3gNV9eVpdmSpinxfK7gQbyI2ageom8lAoKkZ-BqMAcWnAqcMX39Ta-Q54mYrKpmG7rb_00IzaGzGI7-P7n7jb0gT2G7e5zXXva-bKYC8V1TwIfK2Yae9Dy2GZu0_RgJek9594eXoIzJ-pCI8GkKpTTVxIzu7XzJUt5rVulDN_0S142raEGYuKUceH0N11H9vddxVGaAlg0K6ovnnvIMhSuop5gTjQf0Ca6eu8HMo3LOZNMMafiRU3H6L8lRsrO_4hoepBzMBLhCMq5Ox1bl3gc5uUGX23f-o4KkJXygTM4JQfExIB4W1H8jWQk3a1fhEUb8D2UggjGWIVdodIEe3JyPseMKh12g3ZVwV9_CpzaPFWkKlUuoJ8UwEKfonAUNxxGgXTfmv0HBieS3j2Pv_34WvDaDFMVm1Sc9A54oodHb4x5dmIY9d75QbI0L4jZmYlUdTGVuySUA0aUGv5FQwdpomaxuJg82IUZBZuBjn8ONM8vTHul9q6w2wjW5r6fDucoebTLvjGHsL6IBUqyHIwIK2UvmRK8X1IhDU1V795lvXhkAIOBALA-rAA6dipilddat2vnY2R9NjRR3AADmxbzOI2agGKvDeQlHBQNDCt5OIVt3SvHiowWXNKY9OiC5qLY-_BiLVQPvFBefHfc961Lx-S6xebtCthvHSZqDM-NhQUZnW5AEVIxMApyhMXrGseYvbg3mvJ_eyujySlUFx7NTvHzU7OLKioEOfrDpGaqSzlKKGf63wRkjRNWz7JtFBTjL4kI67oHkKIAd3Fetcfur80UKMrPscZxPCrDsjXgtS1IIwJwCQPYVwn9FJ6aX6NH-FoRPw-dMvMDhZWxQeSapMlbbDnUwOKTmL6_qDpWobx4yyJrrpVSTqPNaGf6JqxRUy5nhRpWejkFWTCtLskFkhbAwgMymzz-LzDqwUxsahUzMArcjXrfJng5aV_jwKr-lUtfEDtYbbSL-2scZE9fct4LXgHimiJ-0r4nkUFNO5YgPBRFMOhRCpiKzy3prFPl90ILARURIg0c5z_6vD1cdhB0btqKzZqOTgnkgj7xYtyvLUZCRtvbPtuv6SXgFlbawEUUYgsNijQF5EMstxXhbF1wzbweXySrB3UFSP-d8r82Zxf3K7vDzH7MHTz7u5JR1BUDCaZt87N9xMLgKAC6zWvK_snu4PuOIa4IO9ahTLlkmcByUU4VxXYl6IRD-TGcdVhLr4srGR95VRA5FYracd6iZXjxk_Zjwa-WdRZOSJBUsosBVVvAbdvpIy5WYHMd6acMmugIgDyWkDx_HJr0zmIChxIRXhfZHvqcqjXN_70J9F2St_rnUsjtKRfyZO9RD3jZbqXXTNhRRNu_CVjSZixevQA1fbfuUcSt6GV7CGMQVw54wa9bM7Ip3h3q-JXraHawFp52nMJHnBsOECgExHsOqzyWCtnwPSUh8KXVPQAB5l86cnVV8DEWUJGV8j4r7Da2capcQyyYLHQiW22SF3JGjna7HmaLvx23py7jadhQZkLexoBpB7fbtvzWjCnTTJnraAYoexujSNTqskndvdTpSC4xBgi3Rsw2-1t9pTTMiMLQEVsdaHItE5lUj-IHRZStpP5wNPRsaUr_C_brJtpg9NtCo_OayoPDMFbjcO_bgdROvtAspKGwfYQWMXqdqjdZvbZZAav5ujbgV5Rz7NbJxydy0)

Esta imagen no se actualiza si editan el código de arriba.

</details>

- «Usuario con cuenta» es un actor abstracto: agrupa lo que comparten los tres roles con cuenta.
- El pasajero registrado hereda todo lo del invitado y agrega perfil, favoritos e historial.

**Trazabilidad con el ERS**

| ERS | Casos de uso | Actor |
|---|---|---|
| ACC-01 | Registrarse (incluye Verificar correo o teléfono) · Activar verificación en dos pasos | Invitado · Usuario con cuenta |
| ACC-02 | Iniciar sesión (extensión: Ingresar código 2FA) | Usuario con cuenta |
| ACC-03 | Cerrar sesión | Usuario con cuenta |
| ACC-04 | Recuperar contraseña · Cambiar contraseña | Usuario con cuenta |
| ACC-05 | Configurar perfil · Gestionar favoritos | Pasajero registrado |
| ACC-06 | Configurar preferencias | Usuario con cuenta |
| ACC-07 | Consultar historial | Pasajero registrado |
| RED-01 | Consultar líneas y recorridos | Invitado |
| RED-02 | Consultar paraderos · Gestionar favoritos | Invitado · Pasajero registrado |
| RED-03\* | Ver vehículos en el mapa | Invitado |
| VIA-01 | Vincularse a un vehículo (por QR o por código) · Desvincularse | Invitado |
| VIA-02 | Solicitar parada (incluye Seleccionar paradero de destino) | Invitado |
| VIA-03 | Seguir estado de la solicitud | Invitado |
| VEH-01 | Consultar turnos asignados · Iniciar viaje (incluye Compartir ubicación GPS) · Finalizar viaje | Conductor |
| VEH-02 | Ver alertas de parada | Conductor |
| VEH-03 | Iniciar y finalizar turno (incluyen Registrar estado del vehículo) · Registrar incidencia · Justificar atraso | Conductor |
| ADM-01 | Gestionar líneas, recorridos y paraderos | Administrador |
| ADM-02 | Gestionar conductores · Gestionar vehículos · Actualizar estado del vehículo · Revisar incidencias | Administrador |
| ADM-03 | Gestionar turnos · Definir margen de tolerancia | Administrador |
| ADM-04 | Monitorear operación | Administrador |
| NTF-01 a 03 | Consultar avisos | Invitado · Usuario con cuenta |

\* En el ERS aparece duplicado como RED-02.

**Casos de uso agregados por las decisiones**

| Caso de uso | Consulta | Actor |
|---|---|---|
| Cancelar solicitud de parada (solo mientras está ENVIADA) | C48 | Invitado |
| Activar cuenta de conductor (enlace de 72 h) | C07 | Conductor |
| Revisar paraderos sin registro | C03 | Administrador |
| Cancelar viaje (extiende Revisar incidencias y Gestionar turnos) | C55, C61, C75 | Administrador |
| Avisar incidencia a conductores del recorrido (extiende Revisar incidencias) | C61, respuesta del CEO | Administrador |
| Avisar incidencia a pasajeros (extiende Revisar incidencias) | C61, C80 | Administrador |
| Restablecer verificación en dos pasos de un usuario | C13 | Administrador |
| Deshabilitar cuenta | C26 | Administrador |

Quien reporta una incidencia es el conductor y avisa de inmediato al administrador. El administrador decide si la escala a los otros conductores del recorrido y a los pasajeros (C61).

---

## 7. Diagrama de base de datos

```mermaid
---
config:
  layout: elk
---
erDiagram
    users {
        INTEGER id PK
        ENUM role "Role"
        STRING name
        STRING alias "nullable, 1 a 15"
        STRING alias_normalized UK "nullable"
        STRING email UK "nullable"
        STRING phone UK "nullable"
        STRING password_hash "nullable con Google"
        ENUM auth_provider "AuthProvider"
        STRING provider_user_id "nullable"
        STRING photo_url "nullable"
        ENUM status "AccountStatus"
        DATE verified_at "nullable = sin verificar"
        BOOLEAN two_factor_enabled
        STRING two_factor_secret "cifrado, nullable"
        INTEGER failed_login_attempts
        DATE locked_until "nullable"
        DATE terms_accepted_at
        DATE created_at
        DATE updated_at
    }
    sessions {
        INTEGER id PK
        INTEGER user_id FK
        STRING jti UK
        DATE expires_at
        DATE revoked_at "nullable"
    }
    preferences {
        INTEGER id PK
        INTEGER user_id FK, UK
        STRING language "fijo: es"
        ENUM theme "Theme"
        JSON notifications_by_type "agrupado por rol"
        DATE updated_at
    }
    verification_tokens {
        INTEGER id PK
        INTEGER user_id FK
        ENUM type "TokenType"
        ENUM channel "Channel"
        STRING token_hash
        STRING pending_value "nuevo correo, nullable"
        INTEGER attempts
        DATE expires_at
        DATE used_at "nullable"
    }
    push_tokens {
        INTEGER id PK
        INTEGER user_id FK "nullable"
        UUID guest_session_id FK "nullable"
        STRING token UK
        ENUM platform "Platform"
        DATE last_seen_at
    }
    drivers {
        INTEGER user_id PK, FK
        STRING rut UK
    }
    guest_sessions {
        UUID id PK
        DATE created_at
        DATE last_seen_at
        DATE expires_at
    }
    lines {
        INTEGER id PK
        STRING code UK
        STRING name
        STRING color
        ENUM status "LineStatus"
        STRING status_reason "nullable"
        DATE expected_resume_at "nullable"
        STRING search_text
        DATE created_at
        DATE updated_at
    }
    routes {
        INTEGER id PK
        INTEGER line_id FK
        ENUM direction "Direction"
        JSON geometry "polilínea, nullable hasta calcular"
        INTEGER distance_m "nullable"
        INTEGER estimated_duration_s "nullable"
        ENUM geometry_status "GeometryStatus"
        BOOLEAN is_active
    }
    route_schedules {
        INTEGER id PK
        INTEGER route_id FK
        INTEGER day_of_week "0 a 6"
        TIME start_time
        TIME end_time
    }
    stops {
        INTEGER id PK
        STRING code UK
        STRING name
        DOUBLE latitude
        DOUBLE longitude
        BOOLEAN is_active
        STRING search_text
    }
    route_stops {
        INTEGER id PK
        INTEGER route_id FK
        INTEGER stop_id FK
        INTEGER stop_order
    }
    favorite_lines {
        INTEGER user_id PK, FK
        INTEGER line_id PK, FK
        DATE created_at
    }
    favorite_stops {
        INTEGER user_id PK, FK
        INTEGER stop_id PK, FK
        DATE created_at
    }
    vehicles {
        INTEGER id PK
        STRING identifier UK "número interno"
        STRING license_plate UK "normalizada"
        STRING link_code UK "va en el QR, regenerable"
        INTEGER capacity
        ENUM status "VehicleStatus"
        BOOLEAN is_enabled
    }
    vehicle_status_changes {
        INTEGER id PK
        INTEGER vehicle_id FK
        INTEGER changed_by FK "users.id"
        INTEGER shift_id FK "nullable"
        ENUM from_status "VehicleStatus"
        ENUM to_status "VehicleStatus"
        TEXT reason
        DATE changed_at
    }
    shifts {
        INTEGER id PK
        INTEGER driver_id FK "drivers.user_id"
        INTEGER vehicle_id FK
        INTEGER created_by FK "users.id (admin)"
        DATE scheduled_start
        DATE scheduled_end
        DATE actual_start "nullable"
        DATE actual_end "nullable"
        ENUM status "ShiftStatus"
        INTEGER start_delay_min "nullable"
        BOOLEAN ended_early
        TEXT justification "nullable"
    }
    trips {
        INTEGER id PK
        INTEGER shift_id FK
        INTEGER route_id FK
        INTEGER sequence "orden en el turno"
        DATE scheduled_start
        DATE actual_start "nullable"
        DATE actual_end "nullable"
        ENUM status "TripStatus"
        ENUM end_reason "TripEndReason, nullable"
        ENUM cancel_reason "TripCancelReason, nullable"
        TEXT reason_note "nullable"
        INTEGER start_delay_min "nullable"
        DATE arrived_terminal_at "nullable"
        JSON route_geometry "copia al iniciar"
        DOUBLE last_latitude "nullable"
        DOUBLE last_longitude "nullable"
        DATE last_location_at "nullable"
    }
    trip_stops {
        INTEGER id PK
        INTEGER trip_id FK
        INTEGER stop_id FK
        INTEGER stop_order
        ENUM pass_status "PassStatus"
        DATE passed_at "nullable"
        INTEGER reviewed_by FK "nullable, users.id (admin)"
        DATE reviewed_at "nullable"
    }
    trip_deviations {
        INTEGER id PK
        INTEGER trip_id FK
        DATE started_at
        DATE ended_at "nullable"
        INTEGER max_distance_m
    }
    incidents {
        INTEGER id PK
        INTEGER driver_id FK
        INTEGER vehicle_id FK
        INTEGER trip_id FK "nullable"
        INTEGER reviewed_by FK "nullable"
        ENUM type "IncidentType"
        ENUM severity "Severity"
        TEXT description
        STRING photo_url "nullable"
        ENUM status "IncidentStatus"
        TEXT admin_note "nullable"
        DATE reported_at
        DATE reviewed_at "nullable"
        DATE resolved_at "nullable"
        DATE drivers_notified_at "nullable"
        DATE passengers_notified_at "nullable"
    }
    linkages {
        INTEGER id PK
        INTEGER trip_id FK
        INTEGER user_id FK "nullable"
        UUID guest_session_id FK "nullable"
        ENUM method "LinkMethod"
        DATE linked_at
        DATE unlinked_at "nullable"
        ENUM end_reason "LinkEndReason"
    }
    stop_requests {
        INTEGER id PK
        INTEGER linkage_id FK
        INTEGER stop_id FK
        ENUM status "RequestStatus"
        ENUM close_reason "CloseReason"
        STRING idempotency_key UK "nullable"
        DATE requested_at
        DATE closed_at "nullable"
    }
    notifications {
        INTEGER id PK
        INTEGER user_id FK "nullable"
        UUID guest_session_id FK "nullable"
        ENUM type "NotificationType"
        TEXT message
        JSON payload "qué cambió"
        STRING related_type
        INTEGER related_id
        STRING dedup_key
        DATE created_at
        DATE read_at "nullable"
    }
    operation_settings {
        INTEGER id PK
        INTEGER tolerance_minutes
        INTEGER stale_location_seconds
        INTEGER lost_location_seconds
        INTEGER stop_pass_radius_m
        INTEGER min_request_distance_m
        INTEGER updated_by FK "nullable"
        DATE updated_at
    }

    users ||--o| preferences : "tiene"
    users ||--o{ sessions : "inicia"
    users ||--o{ verification_tokens : "solicita"
    users |o--o{ push_tokens : "registra"
    guest_sessions |o--o{ push_tokens : "registra"
    users ||--o| drivers : "es"
    users ||--o{ favorite_lines : "marca"
    lines ||--o{ favorite_lines : "es favorita"
    users ||--o{ favorite_stops : "marca"
    stops ||--o{ favorite_stops : "es favorito"
    lines ||--|{ routes : "tiene"
    routes ||--o{ route_schedules : "opera"
    routes ||--|{ route_stops : "ordena"
    stops ||--o{ route_stops : "está en"
    drivers ||--o{ shifts : "cumple"
    vehicles ||--o{ shifts : "se usa en"
    users ||--o{ shifts : "crea"
    shifts ||--|{ trips : "incluye"
    routes ||--o{ trips : "sigue"
    trips ||--|{ trip_stops : "copia"
    stops ||--o{ trip_stops : "es"
    users |o--o{ trip_stops : "revisa"
    trips ||--o{ trip_deviations : "registra"
    vehicles ||--o{ vehicle_status_changes : "historial"
    users ||--o{ vehicle_status_changes : "registra"
    shifts |o--o{ vehicle_status_changes : "durante"
    drivers ||--o{ incidents : "reporta"
    vehicles ||--o{ incidents : "afecta"
    trips |o--o{ incidents : "ocurre en"
    users |o--o{ incidents : "revisa"
    trips ||--o{ linkages : "tiene"
    users |o--o{ linkages : "pasajero"
    guest_sessions |o--o{ linkages : "invitado"
    linkages ||--o{ stop_requests : "genera"
    stops ||--o{ stop_requests : "destino"
    users |o--o{ notifications : "recibe"
    guest_sessions |o--o{ notifications : "recibe"
    users |o--o{ operation_settings : "actualiza"
```

- **Herencia:** tabla `users` con `role`, más `drivers` (1:1) para lo propio del conductor. Así `shifts.driver_id` solo acepta conductores. Pasajero y administrador no necesitan tabla propia.
- **Restricciones que el diagrama no muestra:**
  - `UNIQUE (route_id, stop_order)`, `UNIQUE (route_id, stop_id)`, `UNIQUE (shift_id, sequence)` y `UNIQUE (trip_id, stop_order)`.
  - `UNIQUE (line_id, direction)` en `routes`: cada línea tiene como máximo ida y vuelta, sin recorridos circulares (C68). Un recorrido lleva de 2 a 50 paraderos.
  - `UNIQUE (route_id, day_of_week)` en `route_schedules`, con `day_of_week` entre 0 y 6.
  - `CHECK` en `linkages`, `notifications` y `push_tokens`: exactamente uno entre `user_id` y `guest_session_id`.
  - Índices únicos parciales (SQLite y PostgreSQL los soportan): una vinculación activa por pasajero o invitado (`unlinked_at IS NULL`, VIA-01, C47) y una solicitud abierta por vinculación (`status <> 'CLOSED'`, VIA-02, C48).
  - `UNIQUE (user_id, dedup_key)` y `UNIQUE (guest_session_id, dedup_key)` para no duplicar avisos.
  - Únicos por columna: `alias_normalized`, `sessions.jti`, `push_tokens.token`, `vehicles.link_code`, `drivers.rut` y `stop_requests.idempotency_key`.
- **Solo se guarda la última posición** en `trips` para no saturar SQLite (un solo escritor a la vez). Actívenle el modo WAL.
- **Nada se borra físicamente** (`is_active`, `status`): el historial debe sobrevivir a una línea o paradero desactivado (ACC-07). La excepción es lo que nunca se usó en viajes ni asignaciones (C69).
- **Sin ubicación del pasajero:** `operation_settings` no tiene distancia máxima pasajero–vehículo, porque el CEO rechazó esa validación (C46). Para vincularse alcanza con el QR o el código y que haya un viaje en curso.

---

## 8. Mapa de riesgos

```mermaid
block-beta
    columns 6
    p5["5 · Muy alta"] c51[" "] c52[" "] c53[" "] c54[" "] c55[" "]
    p4["4 · Alta"] c41[" "] c42["R7 · R11"] c43["R8"] c44["R3"] c45["R1"]
    p3["3 · Media"] c31[" "] c32[" "] c33["R4 · R5 · R9"] c34[" "] c35["R2"]
    p2["2 · Baja"] c21[" "] c22[" "] c23[" "] c24["R12"] c25["R6 · R10"]
    p1["1 · Muy baja"] c11[" "] c12[" "] c13[" "] c14[" "] c15[" "]
    ej["Probabilidad ↑<br/>Impacto →"] i1["1 · Insignificante"] i2["2 · Menor"] i3["3 · Moderado"] i4["4 · Mayor"] i5["5 · Crítico"]

    classDef bajo fill:#C6EFCE,stroke:#FFFFFF,color:#1E4620
    classDef medio fill:#FFEB9C,stroke:#FFFFFF,color:#5C4400
    classDef alto fill:#FFC7CE,stroke:#FFFFFF,color:#9C0006
    classDef eje fill:transparent,stroke:transparent

    class c11,c12,c13,c14,c15,c21,c22,c31,c41,c51 bajo
    class c23,c24,c25,c32,c33,c34,c42,c43,c52 medio
    class c35,c44,c45,c53,c54,c55 alto
    class p1,p2,p3,p4,p5,i1,i2,i3,i4,i5,ej eje
```

Nivel = probabilidad × impacto: **bajo** 1–5 (verde), **medio** 6–12 (amarillo), **alto** 15–25 (rojo).

| ID | Riesgo | P | I | Nivel | Mitigación |
|---|---|:-:|:-:|---|---|
| R1 | Alcance subestimado: 6 módulos, 3 roles y tiempo real para una pareja en un semestre | 4 | 5 | Alto | MVP por entrega (red → vínculo y parada → conductor → admin); acordar recortes con el profesor |
| R2 | Tiempo real inestable: eventos perdidos o duplicados, reconexiones | 3 | 5 | Alto | Prototipar temprano el flujo de parada; al reconectar, sincronizar pendientes sin repetir alertas (VEH-02) |
| R3 | GPS en segundo plano y push en Android: Expo Go no alcanza, permisos denegados, consumo de batería | 4 | 4 | Alto | Development build desde el inicio (con credenciales FCM para el push); explicar el permiso antes de pedirlo; enviar cada 5 s o 10 m y solo con viaje activo; si el push falla, los avisos siguen dentro de la app |
| R4 | Detección imprecisa de «paradero superado» por error del GPS | 3 | 3 | Medio | Radio de tolerancia más el orden de los paraderos; probar con recorridos simulados |
| R5 | Bloqueos de escritura en SQLite con varios conductores enviando GPS | 3 | 3 | Medio | Modo WAL, guardar solo la última posición, limitar la frecuencia; migrar a PostgreSQL |
| R6 | Vulnerabilidades de autenticación y permisos (tokens, roles, 2FA) | 2 | 5 | Medio | bcrypt, JWT con expiración en SecureStore, permisos por rol en cada ruta, rate-limit, no registrar secretos en logs |
| R7 | Solicitudes de parada falsas con un QR fotografiado | 4 | 2 | Medio | El CEO descartó validar la cercanía del pasajero (C46). Se mitiga con un `link_code` aleatorio que el admin puede regenerar (C45), exigir un viaje en curso, una solicitud abierta por vinculación y rate-limit. La validación por ubicación queda como mejora futura |
| R8 | Problemas de integración app–API (contratos cambiantes, IP local, CORS) | 4 | 3 | Medio | Contrato OpenAPI, variables de entorno, colección de Postman compartida |
| R9 | Costos y trámites: el SMS real requiere un proveedor pagado y la API key de Google Maps exige cuenta de facturación | 3 | 3 | Medio | Apple salió del alcance (C11) y el SMS se simula en desarrollo (C10); empezar por correo y Google |
| R10 | Abandono o carga desigual en la pareja | 2 | 5 | Medio | Tareas asignadas en el tablero; PR revisados por ambos; README al día |
| R11 | Ambigüedades del ERS (restos de otra plantilla, RED-02 duplicado) | 4 | 2 | Medio | Registrar supuestos y validarlos con el ayudante |
| R12 | Distracción del conductor al usar la app mientras maneja | 2 | 4 | Medio | Alertas sonoras que no bloquean (VEH-02); pantalla mínima durante el viaje |
