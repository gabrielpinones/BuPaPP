# VoyBus · Modelo relacional

Modelo de la base de datos que usa el backend: 25 tablas, iguales en SQLite (desarrollo y pruebas) y PostgreSQL (producción). Las crean las 13 migraciones de `Backend/src/db/migrations`; los modelos están en `Backend/src/db/models`. Este documento se generó a partir de esos modelos el 14-12-2026, versión v0.103.0.

**Cómo leerlo:** primero la vista general por módulo, después un diagrama por área con todas sus columnas.
- **Columnas:** `PK` es la clave primaria, `FK` una clave foránea y `UK` un valor único. «opcional» indica que la columna admite `NULL`.
- **Relaciones:** cada línea es una clave foránea. Su etiqueta dice la cardinalidad y la columna que la implementa, por ejemplo `1:N · user_id`: un usuario tiene muchas sesiones y cada sesión es de un solo usuario. Leída desde el otro lado, una relación 1:N es N:1. En el dibujo, `||` es «exactamente uno», `|o` es «cero o uno» (la clave foránea es opcional), `o{` es «cero o muchos» y `o|` es «cero o uno». Las relaciones N:M no tienen una línea propia: se implementan con una tabla intermedia y dos relaciones 1:N (ver «Cardinalidades»).
- **Auditoría:** las claves foráneas `created_by`, `updated_by`, `reviewed_by` y `changed_by` apuntan a `users` y solo registran quién hizo el cambio. Aparecen como columnas, pero no se dibujan como líneas.
- **Dónde verlo:** GitHub dibuja los diagramas Mermaid directamente; en VS Code o VS Codium hace falta la extensión `bierner.markdown-mermaid`.

## Vista general

El modelo se entiende siguiendo una solicitud de parada de punta a punta. Cada flecha va de la tabla «uno» a la tabla «muchos», es una clave foránea y lleva su cardinalidad.

```mermaid
flowchart TB
    subgraph RED["Red de transporte"]
        lines["lines<br/>líneas"] -->|1:N| routes["routes<br/>recorrido por sentido"]
        routes -->|1:N| route_stops["route_stops<br/>paraderos en orden"]
        stops["stops<br/>paraderos"] -->|1:N| route_stops
    end
    subgraph OPE["Operación"]
        drivers["drivers<br/>conductores"] -->|1:N| shifts["shifts<br/>turnos"]
        vehicles["vehicles<br/>buses"] -->|1:N| shifts
        shifts -->|1:N| trips["trips<br/>viajes"]
        trips -->|1:N| trip_stops["trip_stops<br/>paraderos del viaje"]
    end
    subgraph VIA["Viaje del pasajero"]
        linkages["linkages<br/>vinculación al bus"] -->|1:N| stop_requests["stop_requests<br/>solicitudes de parada"]
    end
    subgraph ACC["Cuentas"]
        users["users<br/>pasajero, conductor, admin"]
        guest_sessions["guest_sessions<br/>invitados"]
    end
    users -->|1:1| drivers
    routes -->|1:N| trips
    stops -->|1:N| trip_stops
    trips -->|1:N| linkages
    users -->|1:N| linkages
    guest_sessions -->|1:N| linkages
    stops -->|1:N| stop_requests
```

En palabras: el admin arma la red (líneas, recorridos y paraderos) y asigna turnos a conductor y bus. Cada turno tiene viajes sobre un recorrido. El pasajero o invitado se vincula a un viaje en curso y pide parada en uno de sus paraderos.

Las 12 tablas restantes cuelgan de esa estructura y aparecen con detalle en los diagramas por área:

| Tabla | Depende de | Para qué sirve |
|---|---|---|
| `sessions` | `users` | sesiones revocables (JWT) |
| `verification_tokens` | `users` | códigos de verificación, recuperación y activación |
| `preferences` | `users` (1 a 1) | tema y avisos por tipo |
| `favorite_lines` / `favorite_stops` | `users` + `lines` / `stops` | favoritos del pasajero |
| `notifications` | `users` o `guest_sessions` | avisos dentro de la app |
| `push_tokens` | `users` o `guest_sessions` | teléfonos registrados para push |
| `route_schedules` | `routes` | horario por día |
| `trip_deviations` | `trips` | desvíos del recorrido detectados por GPS |
| `vehicle_status_changes` | `vehicles` (+ `shifts`) | historial de estados del bus |
| `incidents` | `drivers`, `vehicles` (+ `trips`) | incidencias reportadas por el conductor |
| `operation_settings` | — | parámetros de operación (una fila) |

## 1. Cuentas, sesiones y avisos

`users` guarda a pasajeros, conductores y administradores (`role`). El invitado no tiene cuenta: vive en `guest_sessions`. Por eso `notifications` y `push_tokens` tienen dos dueños posibles, `user_id` o `guest_session_id`, y un CHECK exige exactamente uno de los dos. `sessions` permite revocar cada JWT (`jti`) y cerrar todas las sesiones al cambiar la clave (`password_version`).

```mermaid
erDiagram
    users ||--o{ sessions : "1:N · user_id"
    users ||--o{ verification_tokens : "1:N · user_id"
    users ||--o| preferences : "1:1 · user_id"
    users |o--o{ notifications : "1:N · user_id (opcional)"
    guest_sessions |o--o{ notifications : "1:N · guest_session_id (opcional)"
    users |o--o{ push_tokens : "1:N · user_id (opcional)"
    guest_sessions |o--o{ push_tokens : "1:N · guest_session_id (opcional)"
    users {
        int id PK
        enum role "PASSENGER · DRIVER · ADMIN"
        string name
        string alias "opcional"
        string alias_normalized UK "opcional"
        string email UK "opcional"
        string phone UK "opcional"
        string password_hash "opcional"
        enum auth_provider "EMAIL · PHONE · GOOGLE"
        string provider_user_id "opcional"
        string photo_url "opcional"
        enum status "ACTIVE · DISABLED"
        datetime verified_at "opcional"
        bool two_factor_enabled
        string two_factor_secret "opcional"
        int failed_login_attempts
        datetime locked_until "opcional"
        datetime terms_accepted_at
        datetime email_change_requested_at "opcional"
        datetime code_requested_at "opcional"
        int password_version
        datetime created_at
        datetime updated_at
    }
    sessions {
        int id PK
        int user_id FK
        string jti UK
        datetime expires_at
        datetime revoked_at "opcional"
        int password_version
    }
    verification_tokens {
        int id PK
        int user_id FK
        enum type "EMAIL_VERIFICATION · PHONE_VERIFICATION · PASSWORD_RESET · EMAIL_CHANGE · ACCOUNT_ACTIVATION"
        enum channel "EMAIL · SMS"
        string token_hash
        string pending_value "opcional"
        int attempts
        datetime expires_at
        datetime used_at "opcional"
        datetime created_at
    }
    preferences {
        int id PK
        int user_id FK, UK
        string language
        enum theme "LIGHT · DARK · AUTO"
        json notifications_by_type
        datetime updated_at
    }
    guest_sessions {
        uuid id PK
        datetime last_seen_at
        datetime expires_at
        datetime created_at
    }
    notifications {
        int id PK
        int user_id FK "opcional"
        uuid guest_session_id FK "opcional"
        enum type
        text message
        json payload
        string related_type
        int related_id
        string dedup_key "opcional"
        datetime read_at "opcional"
        datetime created_at
    }
    push_tokens {
        int id PK
        int user_id FK "opcional"
        uuid guest_session_id FK "opcional"
        int session_id "opcional"
        string token UK
        enum platform "ANDROID · IOS"
        datetime last_seen_at
    }
```

## 2. Red de transporte

Una línea tiene un recorrido por sentido (`OUTBOUND` e `INBOUND`), cada uno con sus horarios por día y sus paraderos en orden (`route_stops.stop_order`). Los favoritos usan clave primaria compuesta: cada pasajero marca una línea o un paradero una sola vez.

```mermaid
erDiagram
    lines ||--o{ routes : "1:N · line_id"
    routes ||--o{ route_schedules : "1:N · route_id"
    routes ||--o{ route_stops : "1:N · route_id"
    stops ||--o{ route_stops : "1:N · stop_id"
    users ||--o{ favorite_lines : "1:N · user_id"
    lines ||--o{ favorite_lines : "1:N · line_id"
    users ||--o{ favorite_stops : "1:N · user_id"
    stops ||--o{ favorite_stops : "1:N · stop_id"
    lines {
        int id PK
        string code UK
        string name
        string color
        enum status "ACTIVE · SUSPENDED · INACTIVE"
        string status_reason "opcional"
        datetime expected_resume_at "opcional"
        string search_text
        datetime created_at
        datetime updated_at
    }
    routes {
        int id PK
        int line_id FK
        enum direction "OUTBOUND · INBOUND"
        json geometry "opcional"
        int distance_m "opcional"
        int estimated_duration_s "opcional"
        enum geometry_status "PENDING · READY · FAILED"
        bool is_active
    }
    route_schedules {
        int id PK
        int route_id FK
        int day_of_week
        time start_time
        time end_time
    }
    route_stops {
        int id PK
        int route_id FK
        int stop_id FK
        int stop_order
    }
    stops {
        int id PK
        string code UK
        string name
        float latitude
        float longitude
        bool is_active
        string search_text
        enum sector "NORTE · CENTRO · SUR"
        text description "opcional"
        string address "opcional"
        json amenities "opcional"
        string accessibility "opcional"
        string landmark "opcional"
        string image_url "opcional"
        datetime created_at
    }
    favorite_lines {
        int user_id PK, FK
        int line_id PK, FK
        datetime created_at
    }
    favorite_stops {
        int user_id PK, FK
        int stop_id PK, FK
        datetime created_at
    }
```

## 3. Operación: conductores, vehículos y viajes

Un conductor (`drivers`, que extiende a `users`) recibe turnos (`shifts`) con un vehículo. Cada turno tiene viajes (`trips`) en orden (`sequence`) sobre un recorrido. Al iniciar un viaje se copian sus paraderos a `trip_stops`, que registra si cada uno se superó, y la geometría a `trips.route_geometry`; así, cambiar la red no altera los viajes en curso. `vehicle_status_changes` es el historial de estados del vehículo. `operation_settings` es una sola fila con los parámetros de operación.

```mermaid
erDiagram
    users ||--o| drivers : "1:1 · user_id"
    drivers ||--o{ shifts : "1:N · driver_id"
    vehicles ||--o{ shifts : "1:N · vehicle_id"
    shifts ||--o{ trips : "1:N · shift_id"
    routes ||--o{ trips : "1:N · route_id"
    trips ||--o{ trip_stops : "1:N · trip_id"
    stops ||--o{ trip_stops : "1:N · stop_id"
    trips ||--o{ trip_deviations : "1:N · trip_id"
    vehicles ||--o{ vehicle_status_changes : "1:N · vehicle_id"
    shifts |o--o{ vehicle_status_changes : "1:N · shift_id (opcional)"
    drivers ||--o{ incidents : "1:N · driver_id"
    vehicles ||--o{ incidents : "1:N · vehicle_id"
    trips |o--o{ incidents : "1:N · trip_id (opcional)"
    drivers {
        int user_id PK, FK
        string rut UK
    }
    vehicles {
        int id PK
        string identifier UK
        string license_plate UK
        string link_code UK
        int capacity
        enum status "OPERATIONAL · OPERATIONAL_WITH_OBSERVATIONS · MAINTENANCE · OUT_OF_SERVICE"
        bool is_enabled
    }
    shifts {
        int id PK
        int driver_id FK
        int vehicle_id FK
        int created_by FK "auditoría → users"
        datetime scheduled_start
        datetime scheduled_end
        datetime actual_start "opcional"
        datetime actual_end "opcional"
        enum status "SCHEDULED · IN_PROGRESS · FINISHED · CANCELLED · NOT_PERFORMED"
        int start_delay_min "opcional"
        bool ended_early
        text justification "opcional"
    }
    trips {
        int id PK
        int shift_id FK
        int route_id FK
        int sequence
        datetime scheduled_start
        datetime actual_start "opcional"
        datetime actual_end "opcional"
        enum status "SCHEDULED · IN_PROGRESS · FINISHED · CANCELLED"
        enum end_reason "TERMINAL_REACHED · EARLY_FINISH · VEHICLE_OUT_OF_SERVICE · AUTO_CLOSED; opcional"
        enum cancel_reason "ADMIN · NOT_PERFORMED · FORCED_DEACTIVATION; opcional"
        text reason_note "opcional"
        int start_delay_min "opcional"
        datetime arrived_terminal_at "opcional"
        json route_geometry "opcional"
        float last_latitude "opcional"
        float last_longitude "opcional"
        datetime last_location_at "opcional"
    }
    trip_stops {
        int id PK
        int trip_id FK
        int stop_id FK
        int stop_order
        enum pass_status "PENDING · PASSED · UNREGISTERED"
        datetime passed_at "opcional"
        int reviewed_by FK "auditoría → users; opcional"
        datetime reviewed_at "opcional"
    }
    trip_deviations {
        int id PK
        int trip_id FK
        datetime started_at
        datetime ended_at "opcional"
        int max_distance_m
    }
    vehicle_status_changes {
        int id PK
        int vehicle_id FK
        int changed_by FK "auditoría → users"
        int shift_id FK "opcional"
        enum from_status "OPERATIONAL · OPERATIONAL_WITH_OBSERVATIONS · MAINTENANCE · OUT_OF_SERVICE"
        enum to_status "OPERATIONAL · OPERATIONAL_WITH_OBSERVATIONS · MAINTENANCE · OUT_OF_SERVICE"
        text reason "opcional"
        datetime changed_at
    }
    incidents {
        int id PK
        int driver_id FK
        int vehicle_id FK
        int trip_id FK "opcional"
        int reviewed_by FK "auditoría → users; opcional"
        enum type "VEHICLE · ROUTE"
        enum severity "LOW · MEDIUM · HIGH"
        text description
        string photo_url "opcional"
        enum status "OPEN · REVIEWED · RESOLVED"
        text admin_note "opcional"
        datetime reported_at
        datetime reviewed_at "opcional"
        datetime resolved_at "opcional"
        datetime drivers_notified_at "opcional"
        datetime passengers_notified_at "opcional"
    }
    operation_settings {
        int id PK
        int tolerance_minutes
        int stale_location_seconds
        int lost_location_seconds
        int stop_pass_radius_m
        int min_request_distance_m
        int updated_by FK "auditoría → users; opcional"
        datetime updated_at
    }
```

## 4. Viaje del pasajero: vinculación y solicitud de parada

La vinculación (`linkages`) une a un pasajero o a un invitado con un viaje en curso. Un CHECK exige un solo dueño, y un índice único parcial permite solo una vinculación activa por persona. Cada solicitud de parada (`stop_requests`) pasa de `SENT` a `NEXT` y luego a `CLOSED`, con un motivo de cierre. Hay una sola solicitud abierta por vinculación (otro índice parcial), y `idempotency_key` evita los duplicados por reintentos.

```mermaid
erDiagram
    trips ||--o{ linkages : "1:N · trip_id"
    users |o--o{ linkages : "1:N · user_id (opcional)"
    guest_sessions |o--o{ linkages : "1:N · guest_session_id (opcional)"
    linkages ||--o{ stop_requests : "1:N · linkage_id"
    stops ||--o{ stop_requests : "1:N · stop_id"
    linkages {
        int id PK
        int trip_id FK
        int user_id FK "opcional"
        uuid guest_session_id FK "opcional"
        enum method "QR · CODE"
        datetime linked_at
        datetime unlinked_at "opcional"
        enum end_reason "UNLINKED · TRIP_FINISHED · TRIP_CANCELLED; opcional"
    }
    stop_requests {
        int id PK
        int linkage_id FK
        int stop_id FK
        enum status "SENT · NEXT · CLOSED"
        enum close_reason "STOP_PASSED · TRIP_FINISHED · TRIP_CANCELLED · UNLINKED · CANCELLED_BY_PASSENGER · UNREGISTERED_PASS; opcional"
        string idempotency_key "opcional"
        datetime requested_at
        datetime closed_at "opcional"
    }
```

## Cardinalidades

**1:1** (la clave foránea también es clave primaria o única: cada fila de la izquierda tiene a lo más una a la derecha):

| Relación | Clave foránea | Opcional |
|---|---|---|
| `users` → `preferences` | `preferences.user_id` | no |
| `users` → `drivers` | `drivers.user_id` | no |

**1:N** (leída al revés es N:1; por ejemplo, muchos turnos pertenecen a un conductor):

| Relación | Clave foránea | Opcional |
|---|---|---|
| `users` → `sessions` | `sessions.user_id` | no |
| `users` → `verification_tokens` | `verification_tokens.user_id` | no |
| `users` → `notifications` | `notifications.user_id` | sí |
| `guest_sessions` → `notifications` | `notifications.guest_session_id` | sí |
| `users` → `push_tokens` | `push_tokens.user_id` | sí |
| `guest_sessions` → `push_tokens` | `push_tokens.guest_session_id` | sí |
| `lines` → `routes` | `routes.line_id` | no |
| `routes` → `route_schedules` | `route_schedules.route_id` | no |
| `routes` → `route_stops` | `route_stops.route_id` | no |
| `stops` → `route_stops` | `route_stops.stop_id` | no |
| `users` → `favorite_lines` | `favorite_lines.user_id` | no |
| `lines` → `favorite_lines` | `favorite_lines.line_id` | no |
| `users` → `favorite_stops` | `favorite_stops.user_id` | no |
| `stops` → `favorite_stops` | `favorite_stops.stop_id` | no |
| `drivers` → `shifts` | `shifts.driver_id` | no |
| `vehicles` → `shifts` | `shifts.vehicle_id` | no |
| `shifts` → `trips` | `trips.shift_id` | no |
| `routes` → `trips` | `trips.route_id` | no |
| `trips` → `trip_stops` | `trip_stops.trip_id` | no |
| `stops` → `trip_stops` | `trip_stops.stop_id` | no |
| `trips` → `trip_deviations` | `trip_deviations.trip_id` | no |
| `vehicles` → `vehicle_status_changes` | `vehicle_status_changes.vehicle_id` | no |
| `shifts` → `vehicle_status_changes` | `vehicle_status_changes.shift_id` | sí |
| `drivers` → `incidents` | `incidents.driver_id` | no |
| `vehicles` → `incidents` | `incidents.vehicle_id` | no |
| `trips` → `incidents` | `incidents.trip_id` | sí |
| `trips` → `linkages` | `linkages.trip_id` | no |
| `users` → `linkages` | `linkages.user_id` | sí |
| `guest_sessions` → `linkages` | `linkages.guest_session_id` | sí |
| `linkages` → `stop_requests` | `stop_requests.linkage_id` | no |
| `stops` → `stop_requests` | `stop_requests.stop_id` | no |

**N:M**, con una tabla intermedia que tiene una clave foránea hacia cada lado:

| Relación | Tabla intermedia | Qué representa |
|---|---|---|
| `users` N:M `lines` | `favorite_lines` (PK `user_id` + `line_id`) | líneas favoritas de cada pasajero |
| `users` N:M `stops` | `favorite_stops` (PK `user_id` + `stop_id`) | paraderos favoritos de cada pasajero |
| `routes` N:M `stops` | `route_stops` (con `stop_order`) | paraderos de cada recorrido, en orden |
| `trips` N:M `stops` | `trip_stops` (con `pass_status`) | paso del viaje por cada paradero |
| `drivers` N:M `vehicles` | `shifts` | qué conductor maneja qué bus en cada turno |
| `linkages` N:M `stops` | `stop_requests` | paraderos pedidos en cada vinculación |

`notifications`, `push_tokens` y `linkages` tienen dos claves foráneas opcionales (`user_id` y `guest_session_id`) y una regla CHECK que exige exactamente una: cada fila pertenece a una cuenta **o** a un invitado.

## Reglas de integridad

Viven en la base de datos, no solo en el código:

| Regla | Dónde | Qué garantiza |
|---|---|---|
| Claves foráneas | todas las relaciones | no quedan filas huérfanas; borrar un padre con hijos falla |
| `chk_linkages_exactly_one_owner` | `linkages` | la vinculación es de una cuenta o de un invitado, nunca de ambos |
| `chk_notifications_exactly_one_owner` | `notifications` | lo mismo para los avisos |
| `chk_push_tokens_exactly_one_owner` | `push_tokens` | lo mismo para los tokens de push |
| `uq_linkages_active_user` / `uq_linkages_active_guest` (parciales) | `linkages` | una sola vinculación activa por persona |
| `uq_stop_requests_open_per_linkage` (parcial) | `stop_requests` | una sola solicitud abierta por vinculación |
| `uq_notifications_user_dedup` / `uq_notifications_guest_dedup` | `notifications` | un aviso por evento y destinatario (`dedup_key`) |
| `uq_routes_line_direction` | `routes` | un recorrido por línea y sentido |
| `uq_route_stops_route_order` / `uq_route_stops_route_stop` | `route_stops` | orden único y sin paraderos repetidos en un recorrido |
| `uq_route_schedules_route_day` | `route_schedules` | un horario por recorrido y día |
| `chk_route_schedules_day_of_week` | `route_schedules` | el día está entre 0 y 6 |
| `uq_trips_shift_sequence` | `trips` | orden único de los viajes dentro de un turno |
| `uq_trip_stops_trip_order` | `trip_stops` | orden único de los paraderos dentro de un viaje |
| Valores únicos | `users.email`, `users.phone`, `users.alias_normalized`, `lines.code`, `stops.code`, `vehicles.identifier`, `vehicles.license_plate`, `vehicles.link_code`, `drivers.rut`, `sessions.jti`, `push_tokens.token` | sin duplicados en los identificadores visibles |

Las escrituras que tocan varias tablas (iniciar o cerrar un viaje, eliminar una cuenta, cambiar el estado de un vehículo) corren en una transacción.
