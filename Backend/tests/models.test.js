import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { sequelize, applySqlitePragmas } from '../src/db/connection.js';
import { createMigrator } from '../src/db/migrator.js';
import { insertDefaultOperationSettings } from '../src/db/seeders/001-operation-settings.js';
import {
  User,
  Preference,
  Driver,
  GuestSession,
  PushToken,
  Line,
  Route,
  RouteSchedule,
  Stop,
  RouteStop,
  Vehicle,
  Shift,
  Trip,
  TripStop,
  Linkage,
  StopRequest,
  Notification,
  OperationSettings,
} from '../src/db/models/index.js';

// Suite del modelo de datos (Fase 1): corre las migraciones sobre la base
// en memoria compartida y ejercita las restricciones del diagrama 7 —
// únicos simples y compuestos, CHECK, índices únicos parciales, claves
// foráneas — además de las asociaciones entre modelos. SQLite reporta las
// violaciones como "UNIQUE constraint failed: tabla.columna[, ...]".

let admin;
let passenger;
let driverUser;
let driver;
let guest;
let line;
let route;
let stops;
let vehicle;
let shift;
let trip;

const now = () => new Date();
const future = () => new Date(Date.now() + 6 * 60 * 60 * 1000);

// Captura el error de promesa y lo devuelve (null si no hubo error).
const failure = (promise) =>
  promise.then(
    () => null,
    (err) => err,
  );

// Exige que la promesa falle con una violación de restricción de la base. Los
// patrones describen el mensaje de SQLite («UNIQUE constraint failed:
// tabla.columna»); sobre PostgreSQL (TEST_DATABASE_URL) se comprueba lo mismo
// con sus mensajes: clave duplicada con las mismas columnas, CHECK con el mismo
// nombre o clave foránea.
async function expectDbError(promise, pattern) {
  const err = await failure(promise);
  expect(err).not.toBeNull();
  const original = err.original ?? err;
  const raw = String(original.message ?? err.message ?? '');
  if (sequelize.getDialect() === 'sqlite') {
    expect(raw).toMatch(pattern);
    return;
  }
  const [kind] = pattern.source.split(' ');
  if (kind === 'UNIQUE') {
    expect(raw).toMatch(/duplicate key value violates unique constraint/);
    const columns = [...pattern.source.matchAll(/\w+\\\.(\w+)/g)].map((match) => match[1]);
    expect(String(original.detail)).toContain(`Key (${columns.join(', ')})`);
  } else if (kind === 'CHECK') {
    const name = /chk_\w+/.exec(pattern.source)[0];
    expect(raw).toMatch(new RegExp(`violates check constraint "${name}"`));
  } else {
    expect(raw).toMatch(/violates foreign key constraint/);
  }
}

// Nombres de las tablas de la base (SQLite o PostgreSQL).
async function tableNames() {
  const sql =
    sequelize.getDialect() === 'sqlite'
      ? "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
      : "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'";
  const [rows] = await sequelize.query(sql);
  return rows.map((row) => row.name);
}

beforeAll(async () => {
  await applySqlitePragmas(sequelize);
  await createMigrator(sequelize).up();

  admin = await User.create({
    role: 'ADMIN',
    name: 'Admin',
    email: 'admin@test.cl',
    authProvider: 'EMAIL',
    passwordHash: 'hash',
    termsAcceptedAt: now(),
  });
  passenger = await User.create({
    role: 'PASSENGER',
    name: 'Pasajera',
    email: 'pax@test.cl',
    authProvider: 'EMAIL',
    passwordHash: 'hash',
    termsAcceptedAt: now(),
  });
  driverUser = await User.create({
    role: 'DRIVER',
    name: 'Conductora',
    email: 'driver@test.cl',
    authProvider: 'EMAIL',
    passwordHash: 'hash',
    termsAcceptedAt: now(),
  });
  driver = await Driver.create({ userId: driverUser.id, rut: '12345678-9' });
  guest = await GuestSession.create({ lastSeenAt: now(), expiresAt: future() });

  line = await Line.create({
    code: 'L1',
    name: 'Línea 1',
    color: '#FF0000',
    searchText: 'l1 linea 1',
  });
  route = await Route.create({ lineId: line.id, direction: 'OUTBOUND' });
  stops = [];
  for (let i = 1; i <= 3; i += 1) {
    stops.push(
      await Stop.create({
        code: `P${i}`,
        name: `Paradero ${i}`,
        latitude: -33.04,
        longitude: -70.66,
        searchText: `p${i} paradero ${i}`,
      }),
    );
  }
  vehicle = await Vehicle.create({
    identifier: 'V1',
    licensePlate: 'AA11BB',
    linkCode: 'LINK-1',
    capacity: 30,
  });
  shift = await Shift.create({
    driverId: driver.userId,
    vehicleId: vehicle.id,
    createdBy: admin.id,
    scheduledStart: now(),
    scheduledEnd: future(),
  });
  trip = await Trip.create({
    shiftId: shift.id,
    routeId: route.id,
    sequence: 1,
    scheduledStart: now(),
  });
});

afterAll(async () => {
  await sequelize.close();
});

describe('tablas del modelo', () => {
  it('crea las 25 tablas del diagrama 7', async () => {
    // 25 del dominio + las de control de umzug (sequelize_migrations/seeders).
    const domain = (await tableNames()).filter((name) => !name.startsWith('sequelize_'));
    expect(domain).toHaveLength(25);
  });
});

describe('users', () => {
  it('rechaza correos duplicados y permite varios nulos', async () => {
    await expectDbError(
      User.create({
        role: 'PASSENGER',
        name: 'Copia',
        email: 'pax@test.cl',
        authProvider: 'EMAIL',
        passwordHash: 'hash',
        termsAcceptedAt: now(),
      }),
      /UNIQUE constraint failed: users\.email/,
    );
    // Usuarios sin correo (p. ej. solo teléfono) no colisionan entre sí.
    const a = await User.create({
      role: 'PASSENGER',
      name: 'Tel 1',
      phone: '+56911111111',
      authProvider: 'PHONE',
      passwordHash: 'hash',
      termsAcceptedAt: now(),
    });
    const b = await User.create({
      role: 'PASSENGER',
      name: 'Tel 2',
      phone: '+56922222222',
      authProvider: 'PHONE',
      passwordHash: 'hash',
      termsAcceptedAt: now(),
    });
    const aFromDb = await User.findByPk(a.id);
    const bFromDb = await User.findByPk(b.id);
    expect(aFromDb.email).toBeNull();
    expect(bFromDb.email).toBeNull();
  });

  it('aplica valores por defecto', () => {
    expect(passenger.status).toBe('ACTIVE');
    expect(passenger.twoFactorEnabled).toBe(false);
    expect(passenger.failedLoginAttempts).toBe(0);
  });

  it('valida el alias de 1 a 15 caracteres', async () => {
    const err = await failure(passenger.update({ alias: 'abcdefghijklmnop' }));
    expect(err?.name).toBe('SequelizeValidationError');
  });
});

describe('routes y route_schedules', () => {
  it('permite ida y vuelta pero no dos del mismo sentido (C68)', async () => {
    await Route.create({ lineId: line.id, direction: 'INBOUND' });
    await expectDbError(
      Route.create({ lineId: line.id, direction: 'OUTBOUND' }),
      /UNIQUE constraint failed: routes\.line_id, routes\.direction/,
    );
  });

  it('rechaza day_of_week fuera de 0 a 6', async () => {
    await expectDbError(
      RouteSchedule.create({
        routeId: route.id,
        dayOfWeek: 7,
        startTime: '08:00',
        endTime: '22:00',
      }),
      /CHECK constraint failed: chk_route_schedules_day_of_week/,
    );
    const sunday = await RouteSchedule.create({
      routeId: route.id,
      dayOfWeek: 0,
      startTime: '08:00',
      endTime: '22:00',
    });
    expect(sunday.dayOfWeek).toBe(0);
  });

  it('un solo horario por recorrido y día', async () => {
    await expectDbError(
      RouteSchedule.create({
        routeId: route.id,
        dayOfWeek: 0,
        startTime: '09:00',
        endTime: '21:00',
      }),
      /UNIQUE constraint failed: route_schedules\.route_id, route_schedules\.day_of_week/,
    );
  });
});

describe('route_stops y trip_stops', () => {
  it('sin repetir orden ni paradero dentro del recorrido', async () => {
    await RouteStop.create({ routeId: route.id, stopId: stops[0].id, stopOrder: 1 });
    await RouteStop.create({ routeId: route.id, stopId: stops[1].id, stopOrder: 2 });
    await expectDbError(
      RouteStop.create({ routeId: route.id, stopId: stops[2].id, stopOrder: 1 }),
      /UNIQUE constraint failed: route_stops\.route_id, route_stops\.stop_order/,
    );
    await expectDbError(
      RouteStop.create({ routeId: route.id, stopId: stops[0].id, stopOrder: 3 }),
      /UNIQUE constraint failed: route_stops\.route_id, route_stops\.stop_id/,
    );
  });

  it('un solo orden por paradero de viaje', async () => {
    await TripStop.create({ tripId: trip.id, stopId: stops[0].id, stopOrder: 1 });
    await expectDbError(
      TripStop.create({ tripId: trip.id, stopId: stops[1].id, stopOrder: 1 }),
      /UNIQUE constraint failed: trip_stops\.trip_id, trip_stops\.stop_order/,
    );
  });
});

describe('trips', () => {
  it('un solo viaje con la misma secuencia en el turno', async () => {
    await expectDbError(
      Trip.create({ shiftId: shift.id, routeId: route.id, sequence: 1, scheduledStart: now() }),
      /UNIQUE constraint failed: trips\.shift_id, trips\.sequence/,
    );
    await Trip.create({ shiftId: shift.id, routeId: route.id, sequence: 2, scheduledStart: now() });
  });
});

describe('linkages', () => {
  it('exige exactamente un propietario: usuario o invitado', async () => {
    await expectDbError(
      Linkage.create({
        tripId: trip.id,
        userId: passenger.id,
        guestSessionId: guest.id,
        method: 'QR',
        linkedAt: now(),
      }),
      /CHECK constraint failed: chk_linkages_exactly_one_owner/,
    );
    await expectDbError(
      Linkage.create({ tripId: trip.id, method: 'QR', linkedAt: now() }),
      /CHECK constraint failed: chk_linkages_exactly_one_owner/,
    );
  });

  it('una sola vinculación activa por pasajero o invitado (C47)', async () => {
    await Linkage.create({
      tripId: trip.id,
      userId: passenger.id,
      method: 'QR',
      linkedAt: now(),
    });
    await expectDbError(
      Linkage.create({
        tripId: trip.id,
        userId: passenger.id,
        method: 'CODE',
        linkedAt: now(),
      }),
      /UNIQUE constraint failed: linkages\.user_id/,
    );

    await Linkage.create({
      tripId: trip.id,
      guestSessionId: guest.id,
      method: 'CODE',
      linkedAt: now(),
    });
    const otherGuest = await GuestSession.create({ lastSeenAt: now(), expiresAt: future() });
    const second = await Linkage.create({
      tripId: trip.id,
      guestSessionId: otherGuest.id,
      method: 'QR',
      linkedAt: now(),
    });
    await expectDbError(
      Linkage.create({
        tripId: trip.id,
        guestSessionId: otherGuest.id,
        method: 'QR',
        linkedAt: now(),
      }),
      /UNIQUE constraint failed: linkages\.guest_session_id/,
    );

    // Al desvincular, el pasajero puede volver a vincularse.
    second.unlinkedAt = now();
    second.endReason = 'UNLINKED';
    await second.save();
    await Linkage.create({
      tripId: trip.id,
      guestSessionId: otherGuest.id,
      method: 'QR',
      linkedAt: now(),
    });
  });
});

describe('stop_requests', () => {
  let linkage;

  beforeAll(async () => {
    // Reutiliza la vinculación activa que el pasajero ya tiene del bloque
    // de linkages (una sola activa por pasajero, C47).
    linkage = await Linkage.findOne({
      where: { userId: passenger.id, unlinkedAt: null },
    });
  });

  it('una sola solicitud abierta por vinculación (VIA-02, C48)', async () => {
    await StopRequest.create({
      linkageId: linkage.id,
      stopId: stops[0].id,
      status: 'SENT',
      requestedAt: now(),
    });
    await expectDbError(
      StopRequest.create({
        linkageId: linkage.id,
        stopId: stops[1].id,
        status: 'NEXT',
        requestedAt: now(),
      }),
      /UNIQUE constraint failed: stop_requests\.linkage_id/,
    );

    // Al cerrarla se puede pedir de nuevo.
    const open = await StopRequest.findOne({ where: { linkageId: linkage.id } });
    open.status = 'CLOSED';
    open.closeReason = 'STOP_PASSED';
    open.closedAt = now();
    await open.save();
    await StopRequest.create({
      linkageId: linkage.id,
      stopId: stops[1].id,
      status: 'SENT',
      requestedAt: now(),
    });
  });

  it('la clave de idempotencia no se repite en la vinculación (C50)', async () => {
    await StopRequest.create({
      linkageId: linkage.id,
      stopId: stops[2].id,
      status: 'CLOSED',
      closeReason: 'UNLINKED',
      idempotencyKey: 'key-1',
      requestedAt: now(),
      closedAt: now(),
    });
    await expectDbError(
      StopRequest.create({
        linkageId: linkage.id,
        stopId: stops[2].id,
        status: 'CLOSED',
        closeReason: 'TRIP_FINISHED',
        idempotencyKey: 'key-1',
        requestedAt: now(),
        closedAt: now(),
      }),
      /UNIQUE constraint failed: stop_requests\.linkage_id, stop_requests\.idempotency_key/,
    );
  });
});

describe('notifications', () => {
  it('exige exactamente un destinatario', async () => {
    await expectDbError(
      Notification.create({
        userId: passenger.id,
        guestSessionId: guest.id,
        type: 'STOP_NEXT',
        message: 'hola',
        relatedType: 'trip',
        relatedId: trip.id,
      }),
      /CHECK constraint failed: chk_notifications_exactly_one_owner/,
    );
  });

  it('no duplica avisos por destinatario y dedup_key (C83)', async () => {
    await Notification.create({
      userId: passenger.id,
      type: 'TRIP_CANCELLED',
      message: 'Viaje cancelado',
      relatedType: 'trip',
      relatedId: trip.id,
      dedupKey: 'trip-cancel-1',
    });
    await expectDbError(
      Notification.create({
        userId: passenger.id,
        type: 'TRIP_CANCELLED',
        message: 'Viaje cancelado',
        relatedType: 'trip',
        relatedId: trip.id,
        dedupKey: 'trip-cancel-1',
      }),
      /UNIQUE constraint failed: notifications\.user_id, notifications\.dedup_key/,
    );

    const other = await User.create({
      role: 'PASSENGER',
      name: 'Pasajera 3',
      email: 'pax3@test.cl',
      authProvider: 'EMAIL',
      passwordHash: 'hash',
      termsAcceptedAt: now(),
    });
    // La misma clave para otro usuario sí es otro aviso.
    await Notification.create({
      userId: other.id,
      type: 'TRIP_CANCELLED',
      message: 'Viaje cancelado',
      relatedType: 'trip',
      relatedId: trip.id,
      dedupKey: 'trip-cancel-1',
    });
    // Sin dedup_key el aviso puede repetirse.
    await Notification.create({
      userId: other.id,
      type: 'LOCATION_STALE',
      message: 'Señal débil',
      relatedType: 'trip',
      relatedId: trip.id,
    });
    await Notification.create({
      userId: other.id,
      type: 'LOCATION_STALE',
      message: 'Señal débil',
      relatedType: 'trip',
      relatedId: trip.id,
    });
  });

  it('valida el tipo de entidad relacionada', async () => {
    const err = await failure(
      Notification.create({
        userId: passenger.id,
        type: 'GPS_LOST',
        message: 'x',
        relatedType: 'driver',
        relatedId: 1,
      }),
    );
    expect(err?.name).toBe('SequelizeValidationError');
  });
});

describe('push_tokens', () => {
  it('exige exactamente un propietario', async () => {
    await expectDbError(
      PushToken.create({
        userId: passenger.id,
        guestSessionId: guest.id,
        token: 'ExponentPushToken[xxx]',
        platform: 'ANDROID',
        lastSeenAt: now(),
      }),
      /CHECK constraint failed: chk_push_tokens_exactly_one_owner/,
    );
    await PushToken.create({
      userId: passenger.id,
      token: 'ExponentPushToken[xxx]',
      platform: 'ANDROID',
      lastSeenAt: now(),
    });
    await expectDbError(
      PushToken.create({
        userId: passenger.id,
        token: 'ExponentPushToken[xxx]',
        platform: 'IOS',
        lastSeenAt: now(),
      }),
      /UNIQUE constraint failed: push_tokens\.token/,
    );
  });
});

describe('claves foráneas', () => {
  it('rechaza referencias a turnos inexistentes', async () => {
    await expectDbError(
      Trip.create({
        shiftId: 999999,
        routeId: route.id,
        sequence: 99,
        scheduledStart: now(),
      }),
      /FOREIGN KEY constraint failed/,
    );
  });
});

describe('asociaciones', () => {
  it('user → preference y driver', async () => {
    const preference = await Preference.create({ userId: passenger.id });
    const loaded = await User.findByPk(passenger.id, {
      include: [{ model: Preference }, { model: Driver }],
    });
    expect(loaded.Preference.id).toBe(preference.id);
    const loadedDriver = await User.findByPk(driverUser.id, { include: [Driver] });
    expect(loadedDriver.Driver.rut).toBe('12345678-9');
  });

  it('turno → conductor, vehículo y viajes', async () => {
    const loaded = await Shift.findByPk(shift.id, {
      include: [{ model: Driver, include: [User] }, { model: Vehicle }, { model: Trip }],
    });
    expect(loaded.Driver.User.email).toBe('driver@test.cl');
    expect(loaded.Vehicle.identifier).toBe('V1');
    expect(loaded.Trips.map((t) => t.id)).toContain(trip.id);
  });

  it('viaje → paraderos copiados y recorrido', async () => {
    const loaded = await Trip.findByPk(trip.id, {
      include: [{ model: TripStop }, { model: Route, include: [Line] }],
    });
    expect(loaded.TripStops).toHaveLength(1);
    expect(loaded.Route.Line.code).toBe('L1');
  });

  it('vinculación → viaje y solicitudes', async () => {
    const linkage = await Linkage.findOne({
      where: { userId: passenger.id, unlinkedAt: null },
      include: [{ model: Trip }, { model: StopRequest }],
    });
    expect(linkage.Trip.id).toBe(trip.id);
    expect(linkage.StopRequests.length).toBeGreaterThan(0);
  });

  it('favoritos por tabla puente', async () => {
    await passenger.addLine(line.id);
    await passenger.addStop(stops[0].id);
    const favorites = await User.findByPk(passenger.id, {
      include: [{ model: Line }, { model: Stop }],
    });
    expect(favorites.Lines.map((l) => l.id)).toContain(line.id);
    expect(favorites.Stops.map((s) => s.id)).toContain(stops[0].id);
  });
});

describe('operation_settings', () => {
  it('tiene updated_by, agregado en la Fase 1', async () => {
    const description = await sequelize.getQueryInterface().describeTable('operation_settings');
    expect(description).toHaveProperty('updated_by');

    // La suite corre solo migraciones, así que se siembra la fila aquí.
    await insertDefaultOperationSettings(sequelize.getQueryInterface());
    const settings = await OperationSettings.findOne();
    settings.updatedBy = admin.id;
    await settings.save();
    const loaded = await OperationSettings.findOne({ include: [{ model: User }] });
    expect(loaded.User.email).toBe('admin@test.cl');
  });
});
