import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { sequelize, applySqlitePragmas } from '../src/db/connection.js';
import { createMigrator, createSeeder } from '../src/db/migrator.js';
import { Driver, Shift, User, Vehicle } from '../src/db/models/index.js';
import { setUserEnabled } from '../src/modules/adm/accounts.service.js';
import { createVehicle, updateVehicle } from '../src/modules/adm/vehicles.service.js';

// Deshabilitar un conductor o un vehículo (C71) mientras su turno arranca: el
// chequeo de turnos en curso y el cambio de estado deben ir en la misma
// transacción, o la cuenta o el vehículo quedan deshabilitados con un turno en curso.

const MIN = 60000;
let admin;
let ana;
let vehicles;

const tomorrowAt = (hour, minute = 0) => {
  const date = new Date(Date.now() + 24 * 60 * MIN);
  date.setHours(hour, minute, 0, 0);
  return date;
};

const makeShift = (hour, overrides = {}) =>
  Shift.create({
    driverId: ana.id,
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

const startShift = (shift) => () => shift.update({ status: 'IN_PROGRESS' });

beforeAll(async () => {
  await applySqlitePragmas(sequelize);
  await createMigrator(sequelize).up();
  await createSeeder(sequelize).up();
  admin = await User.findOne({ where: { email: 'admin@voybus.cl' } });
  ana = await User.findOne({ where: { email: 'ana.fuentes@voybus.cl' } });
  vehicles = await Vehicle.findAll({ order: [['identifier', 'ASC']] });
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await sequelize.close();
});

describe('deshabilitar con un turno que arranca a la vez (C71)', () => {
  it('rechaza deshabilitar al conductor si su turno pasa a en curso antes del cambio', async () => {
    const user = await User.create({
      role: 'DRIVER',
      name: 'Conductor Carrera',
      email: 'carrera.conductor@voybus.cl',
      authProvider: 'EMAIL',
      verifiedAt: new Date(),
      termsAcceptedAt: new Date(),
    });
    await Driver.create({ userId: user.id, rut: '15432876-1' });
    const shift = await makeShift(4, { driverId: user.id });
    changeBefore(sequelize, 'transaction', startShift(shift));

    await expect(setUserEnabled(user.id, false, { force: true }, admin)).rejects.toMatchObject({
      status: 409,
      code: 'ACTIVE_SHIFT',
    });
    expect((await User.findByPk(user.id)).status).toBe('ACTIVE');
    expect((await Shift.findByPk(shift.id)).status).toBe('IN_PROGRESS');
  });

  it('rechaza deshabilitar el vehículo si su turno pasa a en curso antes del cambio', async () => {
    const { id: vehicleId } = await createVehicle({
      identifier: 'V-CARRERA',
      licensePlate: 'CARR12',
      capacity: 40,
    });
    const shift = await makeShift(6, { vehicleId });
    changeBefore(sequelize, 'transaction', startShift(shift));

    await expect(
      updateVehicle(vehicleId, { isEnabled: false }, { force: true }, admin),
    ).rejects.toMatchObject({ status: 409, code: 'ACTIVE_SHIFT' });
    expect((await Vehicle.findByPk(vehicleId)).isEnabled).toBe(true);
    expect((await Shift.findByPk(shift.id)).status).toBe('IN_PROGRESS');
  });
});
