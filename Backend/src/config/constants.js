// Valores de la tabla «Parámetros» del documento de decisiones que viven en código
// (config). Los que el administrador ajusta en vivo van en la tabla
// operation_settings (migración 001 + seeder), no aquí. Cada valor cita su consulta.

export const SESSION = {
  USER_DAYS: 7, // C15
  GUEST_HOURS: 24, // C06
};

export const LOGIN_LOCK = { MAX_ATTEMPTS: 5, MINUTES: 15 }; // C14, C18

export const VERIFICATION_CODE = {
  LENGTH: 6,
  TTL_MINUTES: 15,
  RESEND_SECONDS: 60,
  MAX_ATTEMPTS: 5,
}; // C10, C12

export const PASSWORD_RESET_LINK_MINUTES = 30; // C19

// Cambio de correo (C24): cuántos códigos puede recibir una misma dirección en 24 h,
// sumando todas las cuentas que la usen de destino (propuesta equipo, hallazgo de
// la auditoría sobre PUT /me/email).
export const EMAIL_CHANGE_MAX_PER_ADDRESS_PER_DAY = 3;

export const RECOVERY_SMS_CODE = { LENGTH: 6, TTL_MINUTES: 10, MAX_ATTEMPTS: 5 }; // C20

export const ACTIVATION_LINK_HOURS = 72; // C07

// Una cuenta de pasajero sin verificar se purga a las 48 h: mientras existe reserva
// el correo o el teléfono de su dueño real (propuesta equipo, hallazgo de la auditoría).
export const UNVERIFIED_ACCOUNT_HOURS = 48;

// Una sesión de invitado vencida se purga a los 30 días con sus vinculaciones,
// solicitudes, avisos y tokens de push (propuesta equipo).
export const GUEST_RETENTION_DAYS = 30;

export const TOTP = { DIGITS: 6, STEP_SECONDS: 30, WINDOW: 1 }; // C13

export const TWOFA_PENDING_MINUTES = 5; // vigencia del paso intermedio de 2FA (propuesta equipo)

export const RATE_LIMIT = { WINDOW_MINUTES: 15, MAX_REQUESTS: 100 }; // límite por IP en /auth (propuesta equipo, convención de seguridad)

// Intentos fallidos de POST /links por IP en la ventana de RATE_LIMIT. El código
// de vínculo tiene 6 dígitos (C45): sin tope se recorre entero en minutos. Un
// pasajero que se equivoca de vez en cuando queda muy por debajo (propuesta equipo).
export const LINK_RATE_LIMIT = { MAX_FAILURES: 20 };

// Solicitudes de parada de una vinculación (VIA-02): sin tope, una sola sesión
// podía acumular filas sin fin y cada lectura las devolvía todas. Una vinculación
// dura un viaje, así que una solicitud por paradero del recorrido es lo más que
// tiene sentido (C68); el límite por sesión frena crear y cancelar en bucle
// (propuesta equipo, hallazgo de la auditoría).
export const MAX_STOP_REQUESTS_PER_LINKAGE = 50;
export const STOP_REQUEST_RATE_LIMIT = { MAX_REQUESTS: 60 };

// Lecturas públicas de la red (líneas y paraderos) por IP en la ventana de
// RATE_LIMIT: sin sesión, así que van acotadas, pero con holgura porque la app
// las consulta a cada toque y varios pasajeros pueden salir por la misma IP
// (propuesta equipo, hallazgo de la auditoría sobre GET /lines).
export const NETWORK_RATE_LIMIT = { MAX_REQUESTS: 600 };

// Tiempo real, por socket (propuesta equipo, hallazgos de la auditoría): las
// salas que puede tener, el cubo de eventos de suscripción (ráfaga y recarga por
// segundo) y cuántos eventos rechazados se toleran antes de cortar la conexión.
// MAX_TRIP_ROOMS da holgura al administrador, que puede seguir varios viajes.
export const SOCKET_LIMITS = {
  MAX_LINE_ROOMS: 20,
  MAX_TRIP_ROOMS: 5,
  BURST_EVENTS: 20,
  REFILL_PER_SECOND: 5,
  MAX_REJECTED_EVENTS: 50,
  LINE_CACHE_SECONDS: 30,
};

// C09: 8 a 15 caracteres ASCII imprimibles sin espacio, con mayúscula, minúscula,
// número y símbolo. Los 32 símbolos aceptados se listan en el README.
export const PASSWORD = {
  MIN: 8,
  MAX: 15,
  RE: /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!-/:-@[-`{-~])[!-~]{8,15}$/,
};

export const PROFILE_PHOTO = { MAX_BYTES: 2 * 1024 * 1024, SIZE_PX: 512 }; // C22

export const INCIDENT_PHOTO = { MAX_BYTES: 5 * 1024 * 1024, MAX_SIDE_PX: 1600 }; // C61

export const UPLOAD_NAME_BYTES = 16; // 128 bits de nombre aleatorio por foto subida (propuesta equipo, seguridad)

export const ALIAS = { MIN: 1, MAX: 15, RE: /^[A-Za-z0-9]{1,15}$/ }; // C23

// Frecuencia con que la app del conductor envía posiciones (lado app, C05).
export const DRIVER_GPS = { INTERVAL_SECONDS: 5, DISTANCE_M: 10 };

export const GPS_ACCURACY_MAX_M = 50; // se descartan lecturas peores que esto (C03)
export const GPS_BATCH_MAX = 100; // tope de posiciones por lote (supuesto, ver README)
// Una lectura fechada más allá de la hora del servidor + esto se descarta (supuesto, ver
// README): fijaría la última señal en el futuro, congelaría la posición y taparía el aviso
// de pérdida de GPS (C85). Absorbe el desfase normal entre el reloj del teléfono y el servidor.
export const GPS_CLOCK_SKEW_SECONDS = 60;

export const HIDE_VEHICLE_AFTER_SECONDS = 600; // ocultar vehículo al pasajero/invitado (C43)

// Rangos que acepta el admin al editar operation_settings (C04, C74). Los
// documentos fijan los valores por defecto, no los límites: son propuesta del
// equipo (README). La pérdida de ubicación va antes de que el vehículo se
// oculte al pasajero (C43).
export const SETTINGS_LIMITS = {
  TOLERANCE_MINUTES: { MIN: 0, MAX: 60 },
  STALE_LOCATION_SECONDS: { MIN: 5, MAX: 300 },
  LOST_LOCATION_SECONDS: { MIN: 10, MAX: HIDE_VEHICLE_AFTER_SECONDS },
};

export const ROUTE_DEVIATION = { DISTANCE_M: 100, SECONDS: 60 }; // C78

export const EARLY_START = { SHIFT_MINUTES: 30, TRIP_MINUTES: 15 }; // C53

export const SHIFT_REMINDER_MINUTES = 30; // C83

export const SHIFT_NOT_PERFORMED_MINUTES = 60; // C64

export const AUTO_CLOSE_TERMINAL_MINUTES = 15; // C55

export const JUSTIFICATION_WINDOW_HOURS = 24; // C63

export const GPS_EPISODE_STABLE_SECONDS = 60; // C84

// Tokens de push: cuántos puede tener un mismo usuario o invitado (el más antiguo
// cede su lugar al nuevo) y cuántos días sin verse antes de purgarlos (propuesta
// equipo, hallazgo de la auditoría sobre POST /push-tokens).
export const MAX_PUSH_TOKENS_PER_OWNER = 10;
export const PUSH_TOKEN_RETENTION_DAYS = 90;

export const NOTIFICATION_RETENTION_DAYS = 90; // C82

export const DEFAULT_PAGE_SIZE = 20; // C32
export const MAX_PAGE_SIZE = 100; // tope de la API (supuesto, ver README)

export const BCRYPT_ROUNDS = 12; // Convenciones · seguridad

export const ROUTE_STOPS = { MIN: 2, MAX: 50 }; // C68

export const ROUTE_SCHEDULES_MAX = 7; // C36: un horario por día de la semana

export const STOPS_NEAR_RADIUS_DEFAULT_M = 500; // radio por defecto de paraderos cercanos (C39)
// Sector por latitud cuando el admin no lo indica: NORTE desde -23.620 (al norte
// del centro), SUR bajo -23.660 (desde la Universidad de Antofagasta hacia el sur).
export const STOP_SECTOR_LATITUDE = { NORTH_FROM: -23.62, SOUTH_BELOW: -23.66 };

export const SEARCH_MIN_LENGTH = 2; // largo mínimo de la búsqueda (propuesta equipo)

// Zona horaria de los horarios de negocio (recorridos y turnos); la API y la BD
// usan UTC en ISO 8601.
export const BUSINESS_TIMEZONE = 'America/Santiago';
