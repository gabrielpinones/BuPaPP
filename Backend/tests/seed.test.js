import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcrypt';
import { sequelize, applySqlitePragmas } from '../src/db/connection.js';
import { createMigrator } from '../src/db/migrator.js';
import { env } from '../src/config/env.js';
import { logger } from '../src/config/logger.js';
import { Driver, Line, Route, Stop, Trip, User, Vehicle } from '../src/db/models/index.js';
import { seedsDemoData, up as seedCatalog } from '../src/db/seeders/002-demo-data.js';

// Seed en producción: solo el admin, con la clave que se define a propósito.
// El catálogo de demostración trae conductores con la clave del admin y
// códigos de vínculo previsibles (VB-001), así que no se siembra salvo que
// SEED_DEMO_DATA=true lo pida. Los casos van en orden y comparten la base:
// cada uno parte de lo que dejó el anterior.

const SEED_PASSWORD = 'Seed#Clave123';
const original = {
  NODE_ENV: env.NODE_ENV,
  SEED_DEMO_DATA: env.SEED_DEMO_DATA,
  ADMIN_SEED_PASSWORD: env.ADMIN_SEED_PASSWORD,
};
const runSeeder = () => seedCatalog({ context: sequelize.getQueryInterface() });
const catalogCounts = async () => ({
  lines: await Line.count(),
  stops: await Stop.count(),
  vehicles: await Vehicle.count(),
  drivers: await Driver.count(),
});

beforeAll(async () => {
  await applySqlitePragmas(sequelize);
  await createMigrator(sequelize).up();
});

afterEach(() => {
  Object.assign(env, original);
  vi.restoreAllMocks();
});

afterAll(async () => {
  await sequelize.close();
});

describe('seedsDemoData', () => {
  it('siembra la demostración salvo en producción, y SEED_DEMO_DATA manda', () => {
    expect(seedsDemoData({ NODE_ENV: 'development' })).toBe(true);
    expect(seedsDemoData({ NODE_ENV: 'test' })).toBe(true);
    expect(seedsDemoData({ NODE_ENV: 'production' })).toBe(false);
    expect(seedsDemoData({ NODE_ENV: 'production', SEED_DEMO_DATA: true })).toBe(true);
    expect(seedsDemoData({ NODE_ENV: 'development', SEED_DEMO_DATA: false })).toBe(false);
  });
});

describe('seed en producción', () => {
  it('sin ADMIN_SEED_PASSWORD no genera una clave ni crea el admin', async () => {
    const warn = vi.spyOn(logger, 'warn');
    Object.assign(env, { NODE_ENV: 'production', ADMIN_SEED_PASSWORD: undefined });

    await expect(runSeeder()).rejects.toThrow(/ADMIN_SEED_PASSWORD/);

    expect(await User.count()).toBe(0);
    expect(warn).not.toHaveBeenCalled();
  });

  it('con la clave definida siembra solo el admin, sin líneas, vehículos ni conductores', async () => {
    Object.assign(env, { NODE_ENV: 'production', ADMIN_SEED_PASSWORD: SEED_PASSWORD });

    await runSeeder();

    const users = await User.findAll();
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({ role: 'ADMIN', email: env.ADMIN_SEED_EMAIL });
    expect(await bcrypt.compare(SEED_PASSWORD, users[0].passwordHash)).toBe(true);
    expect(await catalogCounts()).toEqual({ lines: 0, stops: 0, vehicles: 0, drivers: 0 });
  });

  it('con SEED_DEMO_DATA=true siembra también la demostración y lo avisa', async () => {
    const warn = vi.spyOn(logger, 'warn');
    Object.assign(env, {
      NODE_ENV: 'production',
      ADMIN_SEED_PASSWORD: SEED_PASSWORD,
      SEED_DEMO_DATA: true,
    });

    await runSeeder();

    expect(await catalogCounts()).toEqual({ lines: 3, stops: 10, vehicles: 10, drivers: 3 });
    const passenger = await User.findOne({ where: { email: 'pasajero@voybus.cl' } });
    expect(passenger).toMatchObject({ role: 'PASSENGER', authProvider: 'EMAIL' });
    expect(passenger.verifiedAt).not.toBeNull();
    expect(await bcrypt.compare(SEED_PASSWORD, passenger.passwordHash)).toBe(true);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('SEED_DEMO_DATA=true en producción'));
  });

  it('deja los recorridos READY con geometría y la copia a los viajes en curso', async () => {
    const routes = await Route.scope('withGeometry').findAll();
    expect(routes).toHaveLength(6);
    for (const route of routes) {
      expect(route.geometryStatus).toBe('READY');
      expect(route.geometry?.type).toBe('LineString');
      expect(route.geometry?.coordinates.length).toBeGreaterThanOrEqual(2);
      expect(route.distanceM).toBeGreaterThan(0);
    }

    const trips = await Trip.scope('withGeometry').findAll({ where: { status: 'IN_PROGRESS' } });
    expect(trips).toHaveLength(3);
    for (const trip of trips) {
      expect(trip.routeGeometry?.type).toBe('LineString');
      expect(trip.routeGeometry?.coordinates.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('repetirlo no duplica nada', async () => {
    Object.assign(env, {
      NODE_ENV: 'production',
      ADMIN_SEED_PASSWORD: SEED_PASSWORD,
      SEED_DEMO_DATA: true,
    });

    await runSeeder();

    expect(await User.count()).toBe(5);
    expect(await catalogCounts()).toEqual({ lines: 3, stops: 10, vehicles: 10, drivers: 3 });
  });
});
