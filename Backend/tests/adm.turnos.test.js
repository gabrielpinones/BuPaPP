import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcrypt';
import { sequelize, applySqlitePragmas } from '../src/db/connection.js';
import { createMigrator, createSeeder } from '../src/db/migrator.js';
import {
  Driver,
  Linkage,
  Notification,
  Route,
  Shift,
  Trip,
  User,
  Vehicle,
} from '../src/db/models/index.js';
import { BCRYPT_ROUNDS } from '../src/config/constants.js';
import { getDriver } from '../src/modules/adm/accounts.service.js';
import {
  cancelShift,
  cancelTrip,
  createShift,
  getShift,
  listShifts,
  reassignVehicle,
  updateShift,
  updateTrip,
} from '../src/modules/adm/shifts.service.js';

// Carreras y bordes de los turnos desde administración (C75, C76): chequeos
// de solape y de estado que deben valer aunque otro proceso escriba entre la
// lectura y la escritura, el listado paginado y los avisos al conductor.

const MIN = 60000;
let admin;
let drivers; // carolina, pedro, ana del seed
let vehicles; // V01..V10 ordenados
let routeId;

// Mañana, a la hora local indicada: lejos de los turnos en curso del seed.
const tomorrowAt = (hour, minute = 0) => {
  const date = new Date(Date.now() + 24 * 60 * MIN);
  date.setHours(hour, minute, 0, 0);
  return date;
};

// Cada prueba usa su propia franja horaria para no solaparse con las demás.
const makeShift = (hour, overrides = {}) =>
  Shift.create({
    driverId: drivers.ana.id,
    vehicleId: vehicles[1].id,
    createdBy: admin.id,
    scheduledStart: tomorrowAt(hour),
    scheduledEnd: tomorrowAt(hour + 1),
    status: 'SCHEDULED',
    ...overrides,
  });

// Corre `change` justo antes de la primera llamada a `method` y luego el original.
function changeBefore(target, method, change) {
  const original = target[method];
  return vi.spyOn(target, method).mockImplementationOnce(async (...args) => {
    await change();
    return original.apply(target, args);
  });
}

beforeAll(async () => {
  await applySqlitePragmas(sequelize);
  await createMigrator(sequelize).up();
  await createSeeder(sequelize).up();
  admin = await User.findOne({ where: { email: 'admin@voybus.cl' } });
  drivers = {
    carolina: await User.findOne({ where: { email: 'carolina.rojas@voybus.cl' } }),
    pedro: await User.findOne({ where: { email: 'pedro.soto@voybus.cl' } }),
    ana: await User.findOne({ where: { email: 'ana.fuentes@voybus.cl' } }),
  };
  vehicles = await Vehicle.findAll({ order: [['identifier', 'ASC']] });
  const seedShift = await Shift.findOne({ where: { driverId: drivers.carolina.id } });
  ({ routeId } = await Trip.findOne({ where: { shiftId: seedShift.id } }));
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await sequelize.close();
});

describe('solape de turnos con creaciones simultáneas (C76)', () => {
  const body = (overrides) => ({
    scheduledStart: tomorrowAt(8).toISOString(),
    scheduledEnd: tomorrowAt(10).toISOString(),
    ...overrides,
  });

  it('dos turnos solapados del mismo conductor: se crea uno y el otro da 409', async () => {
    const results = await Promise.allSettled([
      createShift(body({ driverId: drivers.ana.id, vehicleId: vehicles[2].id }), admin),
      createShift(body({ driverId: drivers.ana.id, vehicleId: vehicles[3].id }), admin),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const [rejected] = results.filter((result) => result.status === 'rejected');
    expect(rejected.reason).toMatchObject({ status: 409, code: 'CONFLICT' });
    const created = await Shift.count({
      where: { driverId: drivers.ana.id, scheduledStart: tomorrowAt(8) },
    });
    expect(created).toBe(1);
  });

  it('dos turnos solapados del mismo vehículo: se crea uno y el otro da 409', async () => {
    const window = {
      vehicleId: vehicles[4].id,
      scheduledStart: tomorrowAt(11).toISOString(),
      scheduledEnd: tomorrowAt(13).toISOString(),
    };
    const results = await Promise.allSettled([
      createShift({ ...window, driverId: drivers.pedro.id }, admin),
      createShift({ ...window, driverId: drivers.carolina.id }, admin),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const [rejected] = results.filter((result) => result.status === 'rejected');
    expect(rejected.reason).toMatchObject({ status: 409, code: 'CONFLICT' });
    const created = await Shift.count({
      where: { vehicleId: vehicles[4].id, scheduledStart: tomorrowAt(11) },
    });
    expect(created).toBe(1);
  });
});

// Entre la lectura del estado y la escritura, el conductor inicia o termina
// el turno o el viaje: la escritura del admin no debe pisar ese estado.
describe('cambios de estado concurrentes (C55, C75)', () => {
  it('editar un turno que el conductor acaba de iniciar da 409 y no lo toca', async () => {
    const shift = await makeShift(14);
    changeBefore(Vehicle, 'findByPk', () =>
      Shift.update({ status: 'IN_PROGRESS' }, { where: { id: shift.id } }),
    );
    await expect(updateShift(shift.id, { vehicleId: vehicles[7].id })).rejects.toMatchObject({
      status: 409,
      code: 'SHIFT_NOT_SCHEDULED',
    });
    const stored = await Shift.findByPk(shift.id);
    expect(stored).toMatchObject({ status: 'IN_PROGRESS', vehicleId: vehicles[1].id });
  });

  it('cancelar un turno que el conductor acaba de iniciar da 409 y no toca sus viajes', async () => {
    const shift = await makeShift(15);
    const trip = await Trip.create({
      shiftId: shift.id,
      routeId,
      sequence: 1,
      scheduledStart: tomorrowAt(15, 10),
    });
    changeBefore(sequelize, 'transaction', () =>
      Shift.update({ status: 'IN_PROGRESS' }, { where: { id: shift.id } }),
    );
    await expect(cancelShift(shift.id)).rejects.toMatchObject({
      status: 409,
      code: 'SHIFT_NOT_SCHEDULED',
    });
    expect(await Shift.findByPk(shift.id)).toMatchObject({ status: 'IN_PROGRESS' });
    expect(await Trip.findByPk(trip.id)).toMatchObject({ status: 'SCHEDULED', cancelReason: null });
  });

  it('editar un viaje que el conductor acaba de iniciar da 409 y no lo toca', async () => {
    const shift = await makeShift(16);
    const trip = await Trip.create({
      shiftId: shift.id,
      routeId,
      sequence: 1,
      scheduledStart: tomorrowAt(16, 10),
    });
    changeBefore(Route, 'findByPk', () =>
      Trip.update({ status: 'IN_PROGRESS' }, { where: { id: trip.id } }),
    );
    await expect(
      updateTrip(trip.id, { scheduledStart: tomorrowAt(16, 20).toISOString() }),
    ).rejects.toMatchObject({ status: 409, code: 'TRIP_NOT_SCHEDULED' });
    const stored = await Trip.findByPk(trip.id);
    expect(stored.status).toBe('IN_PROGRESS');
    expect(+stored.scheduledStart).toBe(+tomorrowAt(16, 10));
  });

  it('cancelar un viaje que el conductor acaba de terminar da 409 y no lo toca', async () => {
    const shift = await makeShift(17, { status: 'IN_PROGRESS' });
    const trip = await Trip.create({
      shiftId: shift.id,
      routeId,
      sequence: 1,
      scheduledStart: tomorrowAt(17, 10),
      status: 'IN_PROGRESS',
    });
    changeBefore(sequelize, 'transaction', () =>
      Trip.update({ status: 'FINISHED' }, { where: { id: trip.id } }),
    );
    await expect(cancelTrip(trip.id)).rejects.toMatchObject({ status: 409, code: 'TRIP_CLOSED' });
    expect(await Trip.findByPk(trip.id)).toMatchObject({ status: 'FINISHED', cancelReason: null });
  });

  it('cambiar el vehículo de un turno que acaba de cerrarse da 409 y no lo toca', async () => {
    const shift = await makeShift(18);
    changeBefore(Vehicle, 'findByPk', () =>
      Shift.update({ status: 'FINISHED' }, { where: { id: shift.id } }),
    );
    await expect(reassignVehicle(shift.id, { vehicleId: vehicles[8].id })).rejects.toMatchObject({
      status: 409,
      code: 'SHIFT_CLOSED',
    });
    expect(await Shift.findByPk(shift.id)).toMatchObject({
      status: 'FINISHED',
      vehicleId: vehicles[1].id,
    });
  });

  it('cambiar el vehículo si otro proceso mueve el horario del turno a uno con solape da 409', async () => {
    const shift = await makeShift(2);
    await makeShift(4, { driverId: drivers.pedro.id, vehicleId: vehicles[5].id });
    changeBefore(sequelize, 'transaction', () =>
      Shift.update(
        { scheduledStart: tomorrowAt(4), scheduledEnd: tomorrowAt(5) },
        { where: { id: shift.id } },
      ),
    );
    await expect(reassignVehicle(shift.id, { vehicleId: vehicles[5].id })).rejects.toMatchObject({
      status: 409,
      code: 'CONFLICT',
    });
    expect(await Shift.findByPk(shift.id)).toMatchObject({ vehicleId: vehicles[1].id });
  });
});

describe('listado de turnos (ADM-03)', () => {
  it('cuenta cada turno una vez y entrega sus viajes por secuencia', async () => {
    const user = await User.create({
      role: 'DRIVER',
      name: 'Conductor Listado',
      email: 'conductor.listado@voybus.cl',
      authProvider: 'EMAIL',
      passwordHash: await bcrypt.hash('Lis#Clave123', BCRYPT_ROUNDS),
      verifiedAt: new Date(),
      termsAcceptedAt: new Date(),
    });
    await Driver.create({ userId: user.id, rut: '17890123-4' });
    const shift = await makeShift(19, { driverId: user.id, vehicleId: vehicles[9].id });
    for (const sequence of [3, 1, 2]) {
      await Trip.create({
        shiftId: shift.id,
        routeId,
        sequence,
        scheduledStart: tomorrowAt(19, sequence * 10),
      });
    }
    const list = await listShifts({ driverId: user.id });
    expect(list.total).toBe(1);
    expect(list.items).toHaveLength(1);
    expect(list.items[0].trips.map((trip) => trip.sequence)).toEqual([1, 2, 3]);
    // El admin ve de quién es cada turno, en el listado y en el detalle.
    expect(list.items[0].driver).toEqual({ id: user.id, name: 'Conductor Listado' });
    expect((await getShift(shift.id)).driver).toEqual({ id: user.id, name: 'Conductor Listado' });
  });
});

describe('avisos de cambios al conductor (C75, NTF-02)', () => {
  it('dos ediciones en el mismo milisegundo avisan dos veces', async () => {
    const shift = await makeShift(20);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now());
    await updateShift(shift.id, { scheduledEnd: tomorrowAt(20, 50).toISOString() });
    await updateShift(shift.id, { scheduledEnd: tomorrowAt(20, 40).toISOString() });
    const notices = await Notification.count({
      where: {
        userId: drivers.ana.id,
        type: 'ASSIGNMENT_CHANGED',
        relatedType: 'shift',
        relatedId: shift.id,
      },
    });
    expect(notices).toBe(2);
  });
});

describe('precedencia de las validaciones al crear un turno (C76)', () => {
  it('con solape y un recorrido inexistente responde el 409 del solape', async () => {
    await makeShift(21);
    await expect(
      createShift(
        {
          driverId: drivers.ana.id,
          vehicleId: vehicles[2].id,
          scheduledStart: tomorrowAt(21).toISOString(),
          scheduledEnd: tomorrowAt(22).toISOString(),
          trips: [{ routeId: 999999, scheduledStart: tomorrowAt(21, 10).toISOString() }],
        },
        admin,
      ),
    ).rejects.toMatchObject({ status: 409, code: 'CONFLICT' });
  });
});

describe('estados que admiten el cambio aunque cambien entretanto (C55, C60, C75)', () => {
  it('cambiar el vehículo de un turno que el conductor acaba de iniciar se aplica', async () => {
    const shift = await makeShift(22);
    changeBefore(Vehicle, 'findByPk', () =>
      Shift.update({ status: 'IN_PROGRESS' }, { where: { id: shift.id } }),
    );
    await reassignVehicle(shift.id, { vehicleId: vehicles[5].id });
    expect(await Shift.findByPk(shift.id)).toMatchObject({
      status: 'IN_PROGRESS',
      vehicleId: vehicles[5].id,
    });
    const notice = await Notification.findOne({
      where: { userId: drivers.ana.id, relatedType: 'shift', relatedId: shift.id },
    });
    expect(notice.payload.detail).toContain('vuelven a estar disponibles');
  });

  it('cancelar un viaje que el conductor acaba de iniciar lo cancela y cierra su contexto VIA', async () => {
    const shift = await makeShift(23, { status: 'IN_PROGRESS' });
    const trip = await Trip.create({
      shiftId: shift.id,
      routeId,
      sequence: 1,
      scheduledStart: tomorrowAt(23, 10),
    });
    const passenger = await User.create({
      role: 'PASSENGER',
      name: 'Pasajera Cancelación',
      email: 'pasajera.cancelacion@voybus.cl',
      authProvider: 'EMAIL',
      passwordHash: await bcrypt.hash('Can#Clave123', BCRYPT_ROUNDS),
      verifiedAt: new Date(),
      termsAcceptedAt: new Date(),
    });
    const linkage = await Linkage.create({
      tripId: trip.id,
      userId: passenger.id,
      method: 'QR',
      linkedAt: new Date(),
    });
    changeBefore(sequelize, 'transaction', () =>
      Trip.update({ status: 'IN_PROGRESS', actualStart: new Date() }, { where: { id: trip.id } }),
    );
    const result = await cancelTrip(trip.id);
    expect(result.status).toBe('CANCELLED');
    expect(await Trip.findByPk(trip.id)).toMatchObject({
      status: 'CANCELLED',
      cancelReason: 'ADMIN',
    });
    const stored = await Linkage.findByPk(linkage.id);
    expect(stored.endReason).toBe('TRIP_CANCELLED');
    expect(stored.unlinkedAt).toBeTruthy();
  });

  it('cancelar un viaje que se cerró antes de iniciar da 409 TRIP_CLOSED', async () => {
    const shift = await makeShift(7);
    const trip = await Trip.create({
      shiftId: shift.id,
      routeId,
      sequence: 1,
      scheduledStart: tomorrowAt(7, 10),
    });
    changeBefore(sequelize, 'transaction', () =>
      Trip.update(
        { status: 'CANCELLED', cancelReason: 'NOT_PERFORMED' },
        { where: { id: trip.id } },
      ),
    );
    await expect(cancelTrip(trip.id)).rejects.toMatchObject({ status: 409, code: 'TRIP_CLOSED' });
    expect(await Trip.findByPk(trip.id)).toMatchObject({ cancelReason: 'NOT_PERFORMED' });
  });
});

describe('detalle de un turno (ADM-03)', () => {
  it('entrega los viajes por secuencia aunque se hayan creado desordenados', async () => {
    const shift = await makeShift(6);
    for (const sequence of [3, 1, 2]) {
      await Trip.create({
        shiftId: shift.id,
        routeId,
        sequence,
        scheduledStart: tomorrowAt(6, sequence * 10),
      });
    }
    // En SQLite el índice único (shift_id, sequence) ya entrega los viajes
    // ordenados: con el pragma, una consulta sin ORDER BY los da al revés.
    const sqlite = sequelize.getDialect() === 'sqlite';
    if (sqlite) await sequelize.query('PRAGMA reverse_unordered_selects = ON');
    try {
      const detail = await getShift(shift.id);
      expect(detail.trips.map((trip) => trip.sequence)).toEqual([1, 2, 3]);
    } finally {
      if (sqlite) await sequelize.query('PRAGMA reverse_unordered_selects = OFF');
    }
  });
});

describe('detalle del conductor', () => {
  let nextRut = 30000000;
  const makeDriver = async () => {
    const number = nextRut++;
    const user = await User.create({
      role: 'DRIVER',
      name: `Conductor Detalle ${number}`,
      email: `detalle.${number}@voybus.cl`,
      authProvider: 'EMAIL',
      passwordHash: await bcrypt.hash('Det#Clave123', BCRYPT_ROUNDS),
      verifiedAt: new Date(),
      termsAcceptedAt: new Date(),
    });
    await Driver.create({ userId: user.id, rut: `${number}-${number % 10}` });
    return user;
  };

  it('lista los turnos por inicio programado ascendente aunque se hayan creado desordenados', async () => {
    const user = await makeDriver();
    const late = await makeShift(12, { driverId: user.id });
    const early = await makeShift(3, { driverId: user.id });
    const middle = await makeShift(9, { driverId: user.id });
    const detail = await getDriver(user.id);
    expect(detail.shifts.map((shift) => shift.id)).toEqual([early.id, middle.id, late.id]);
  });

  it('entrega los viajes de cada turno por secuencia aunque se hayan creado desordenados', async () => {
    const user = await makeDriver();
    const shift = await makeShift(9, { driverId: user.id });
    for (const sequence of [3, 1, 2]) {
      await Trip.create({
        shiftId: shift.id,
        routeId,
        sequence,
        scheduledStart: tomorrowAt(9, sequence * 10),
      });
    }
    // Sin el pragma, el índice único (shift_id, sequence) ordena solo y la prueba no demuestra nada.
    const sqlite = sequelize.getDialect() === 'sqlite';
    if (sqlite) await sequelize.query('PRAGMA reverse_unordered_selects = ON');
    try {
      const detail = await getDriver(user.id);
      expect(detail.shifts[0].trips.map((trip) => trip.sequence)).toEqual([1, 2, 3]);
    } finally {
      if (sqlite) await sequelize.query('PRAGMA reverse_unordered_selects = OFF');
    }
  });

  it('un turno programado sin viajes devuelve trips vacío', async () => {
    const user = await makeDriver();
    const shift = await makeShift(9, { driverId: user.id });
    const detail = await getDriver(user.id);
    expect(detail.shifts).toHaveLength(1);
    expect(detail.shifts[0]).toMatchObject({ id: shift.id, status: 'SCHEDULED', trips: [] });
  });

  it('no incluye los turnos finalizados ni cancelados', async () => {
    const user = await makeDriver();
    await makeShift(3, { driverId: user.id, status: 'FINISHED' });
    await makeShift(9, { driverId: user.id, status: 'CANCELLED' });
    const open = await makeShift(12, { driverId: user.id });
    const detail = await getDriver(user.id);
    expect(detail.shifts.map((shift) => shift.id)).toEqual([open.id]);
  });

  it('lista con su estado el viaje cancelado de un turno en curso', async () => {
    const user = await makeDriver();
    const shift = await makeShift(9, { driverId: user.id, status: 'IN_PROGRESS' });
    const trip = await Trip.create({
      shiftId: shift.id,
      routeId,
      sequence: 1,
      scheduledStart: tomorrowAt(9, 10),
      status: 'CANCELLED',
    });
    const detail = await getDriver(user.id);
    expect(detail.shifts).toHaveLength(1);
    expect(detail.shifts[0].status).toBe('IN_PROGRESS');
    expect(detail.shifts[0].trips).toEqual([
      expect.objectContaining({ id: trip.id, sequence: 1, status: 'CANCELLED' }),
    ]);
  });
});
