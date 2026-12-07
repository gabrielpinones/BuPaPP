import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sequelize, applySqlitePragmas } from '../src/db/connection.js';
import { createMigrator, createSeeder } from '../src/db/migrator.js';
import { Shift, User, Vehicle } from '../src/db/models/index.js';
import { createShift } from '../src/modules/adm/shifts.service.js';

// Carreras y bordes de los turnos desde administración (C75, C76): chequeos
// de solape y de estado que deben valer aunque otro proceso escriba entre la
// lectura y la escritura, el listado paginado y los avisos al conductor.

const MIN = 60000;
let admin;
let drivers; // carolina, pedro, ana del seed
let vehicles; // V01..V10 ordenados

// Mañana, a la hora local indicada: lejos de los turnos en curso del seed.
const tomorrowAt = (hour, minute = 0) => {
  const date = new Date(Date.now() + 24 * 60 * MIN);
  date.setHours(hour, minute, 0, 0);
  return date;
};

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
