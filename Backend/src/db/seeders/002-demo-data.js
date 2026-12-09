import { randomBytes } from 'node:crypto';
<<<<<<< HEAD
=======
import { readFileSync } from 'node:fs';
>>>>>>> origin/front/pasajero
import bcrypt from 'bcrypt';
import { DateTime } from 'luxon';
import { env } from '../../config/env.js';
import { BCRYPT_ROUNDS, BUSINESS_TIMEZONE } from '../../config/constants.js';
import { logger } from '../../config/logger.js';
import { defineUser } from '../models/user.js';
import { definePreference } from '../models/preference.js';
import { defineDriver } from '../models/driver.js';
import { defineLine } from '../models/line.js';
import { defineRoute } from '../models/route.js';
import { defineRouteSchedule } from '../models/routeSchedule.js';
import { defineRouteStop } from '../models/routeStop.js';
import { defineShift } from '../models/shift.js';
import { defineStop } from '../models/stop.js';
import { defineTrip } from '../models/trip.js';
import { defineTripStop } from '../models/tripStop.js';
import { defineVehicle } from '../models/vehicle.js';
import { normalizeSearchText } from '../../modules/red/search.service.js';

// Datos de prueba del catálogo (convenciones del documento de decisiones):
// admin con el correo del CEO, 3 líneas con ida y vuelta y sus horarios,
// al menos 10 paraderos y 10 vehículos, conductores y turnos de hoy con
// viajes en curso para las demos y el simulador (C44).
//
// Idempotente: cada bloque se salta si ya hay datos. Las claves iniciales
// salen de ADMIN_SEED_PASSWORD o se generan al azar y se muestran una vez
// en los logs (decisión documentada en el README).
//
// Producción solo siembra el admin: el catálogo de demostración trae
// conductores que comparten la clave del admin y vehículos con códigos de
// vínculo previsibles (VB-001), y una clave generada no debe quedar en los
// logs de un servidor. Ver seedsDemoData y resolveSeedPassword.
//
// Los modelos se definen sobre la instancia de Sequelize del contexto de
// umzug (no sobre el singleton de models/index.js): umzug carga este
// módulo con import() dinámico y bajo Vitest puede crear un segundo grafo
// de módulos con otra conexión :memory: vacía. Los define/associate son
// funciones puras, así que aquí basta definir; no se usan asociaciones.

const PASSWORD_FALLBACK = () => `VB${randomBytes(6).toString('hex')}!`;

// SEED_DEMO_DATA manda; sin valor, la demostración se siembra en desarrollo y
// pruebas, y no en producción.
export function seedsDemoData({ NODE_ENV, SEED_DEMO_DATA }) {
  return SEED_DEMO_DATA ?? NODE_ENV !== 'production';
}

function resolveSeedPassword(role) {
  if (env.ADMIN_SEED_PASSWORD) return env.ADMIN_SEED_PASSWORD;
  if (env.NODE_ENV === 'production') {
    throw new Error(
      `Define ADMIN_SEED_PASSWORD para sembrar la contraseña de ${role}: ` +
        'en producción el seed no genera claves ni las muestra en los logs.',
    );
  }
  const generated = PASSWORD_FALLBACK();
  logger.warn(
    `ADMIN_SEED_PASSWORD no está definida: la contraseña de ${role} del seed es "${generated}". ` +
      'Guárdala o define la variable para una clave estable.',
  );
  return generated;
}

const hash = (password) => bcrypt.hash(password, BCRYPT_ROUNDS);

<<<<<<< HEAD
=======
function loadRouteGeometries() {
  try {
    return JSON.parse(readFileSync(new URL('./data/route-geometry.json', import.meta.url), 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    throw err;
  }
}

const ROUTE_GEOMETRIES = loadRouteGeometries();

>>>>>>> origin/front/pasajero
// Paraderos sobre dos ejes del centro de Antofagasta (datos ficticios).
const STOPS = [
  { code: 'P01', name: 'Terminal de Buses', latitude: -23.6392, longitude: -70.3891 },
  { code: 'P02', name: 'Mercado Central', latitude: -23.6421, longitude: -70.3922 },
  { code: 'P03', name: 'Plaza de Armas', latitude: -23.6465, longitude: -70.395 },
  { code: 'P04', name: 'Catedral de Antofagasta', latitude: -23.6488, longitude: -70.3978 },
  { code: 'P05', name: 'Avenida Brasil', latitude: -23.6521, longitude: -70.3998 },
  { code: 'P06', name: 'Hospital Regional', latitude: -23.6557, longitude: -70.4015 },
<<<<<<< HEAD
  { code: 'P07', name: 'Universidad de Antofagasta', latitude: -23.6584, longitude: -70.4042 },
  { code: 'P08', name: 'Mall Plaza', latitude: -23.6612, longitude: -70.4077 },
  { code: 'P09', name: 'Balneario Municipal', latitude: -23.6641, longitude: -70.4103 },
  { code: 'P10', name: 'Ex Isla', latitude: -23.6675, longitude: -70.4131 },
=======
  { code: 'P07', name: 'Universidad de Antofagasta', latitude: -23.658794, longitude: -70.403006 },
  { code: 'P08', name: 'Mall Plaza', latitude: -23.661346, longitude: -70.403708 },
  { code: 'P09', name: 'Balneario Municipal', latitude: -23.666078, longitude: -70.405415 },
  { code: 'P10', name: 'Ex Isla', latitude: -23.670054, longitude: -70.40788 },
>>>>>>> origin/front/pasajero
];

const LINES = [
  {
    code: '101',
    name: 'Línea 101 · Terminal–Ex Isla',
    color: '#E53935',
    stops: [0, 1, 2, 3, 4, 5],
  },
  { code: '102', name: 'Línea 102 · Plaza–Mall', color: '#1E88E5', stops: [2, 3, 4, 5, 6, 7] },
  {
    code: '103',
    name: 'Línea 103 · Hospital–Ex Isla',
    color: '#FDD835',
    stops: [4, 5, 6, 7, 8, 9],
  },
];

const SCHEDULES = [
  { dayOfWeek: 1, startTime: '06:30', endTime: '22:30' },
  { dayOfWeek: 2, startTime: '06:30', endTime: '22:30' },
  { dayOfWeek: 3, startTime: '06:30', endTime: '22:30' },
  { dayOfWeek: 4, startTime: '06:30', endTime: '22:30' },
  { dayOfWeek: 5, startTime: '06:30', endTime: '22:30' },
  { dayOfWeek: 6, startTime: '07:00', endTime: '22:00' },
  { dayOfWeek: 0, startTime: '08:00', endTime: '21:00' },
];

const VEHICLES = [
  ['V01', 'BKDX42'],
  ['V02', 'GHTR17'],
  ['V03', 'LMNP33'],
  ['V04', 'QRST09'],
  ['V05', 'WXYZ51'],
  ['V06', 'ABCD77'],
  ['V07', 'EFGH23'],
  ['V08', 'JKLM60'],
  ['V09', 'NOPQ88'],
  ['V10', 'RSTU05'],
];

const DRIVERS = [
  { name: 'Carolina Rojas', email: 'carolina.rojas@voybus.cl', rut: '12345678-5' },
  { name: 'Pedro Soto', email: 'pedro.soto@voybus.cl', rut: '15345678-2' },
  { name: 'Ana Fuentes', email: 'ana.fuentes@voybus.cl', rut: '18345678-9' },
];

const todayAt = (hour, minute = 0) =>
  DateTime.now().setZone(BUSINESS_TIMEZONE).startOf('day').set({ hour, minute }).toUTC().toJSDate();

export async function up({ context: queryInterface }) {
  const sequelize = queryInterface.sequelize;
  const User = defineUser(sequelize);
  const Preference = definePreference(sequelize);
  const Driver = defineDriver(sequelize);
  const Line = defineLine(sequelize);
  const Route = defineRoute(sequelize);
  const RouteSchedule = defineRouteSchedule(sequelize);
  const RouteStop = defineRouteStop(sequelize);
  const Shift = defineShift(sequelize);
  const Stop = defineStop(sequelize);
  const Trip = defineTrip(sequelize);
  const TripStop = defineTripStop(sequelize);
  const Vehicle = defineVehicle(sequelize);

  // --- Admin con el correo del CEO (C07) ---
  if ((await User.count({ where: { role: 'ADMIN' } })) === 0) {
    await User.create({
      role: 'ADMIN',
      name: 'Administrador VoyBus',
      email: env.ADMIN_SEED_EMAIL,
      authProvider: 'EMAIL',
      passwordHash: await hash(resolveSeedPassword('admin')),
      verifiedAt: new Date(),
      termsAcceptedAt: new Date(),
    });
  }

  if (!seedsDemoData(env)) {
    logger.info(
      'Seed sin catálogo de demostración (producción); SEED_DEMO_DATA=true lo siembra igual.',
    );
    return;
  }
  if (env.NODE_ENV === 'production') {
    logger.warn(
      'SEED_DEMO_DATA=true en producción: se crean conductores de demostración con la clave del admin.',
    );
  }

  // --- Paraderos (al menos 10, RED-02) ---
  let stops = await Stop.findAll({ order: [['code', 'ASC']] });
  if (stops.length === 0) {
    stops = [];
    for (const seed of STOPS) {
      stops.push(
        await Stop.create({
          ...seed,
          searchText: normalizeSearchText(seed.code, seed.name),
        }),
      );
    }
  }

  // --- Líneas con ida y vuelta, horarios y paraderos ordenados (RED-01) ---
  if ((await Line.count()) === 0) {
    for (const seed of LINES) {
      const line = await Line.create({
        code: seed.code,
        name: seed.name,
        color: seed.color,
        searchText: normalizeSearchText(seed.code, seed.name),
      });
      const ordered = seed.stops.map((index) => stops[index]);
      for (const [direction, way] of [
        ['OUTBOUND', ordered],
        ['INBOUND', [...ordered].reverse()],
      ]) {
<<<<<<< HEAD
        const route = await Route.create({
          lineId: line.id,
          direction,
          geometryStatus: 'PENDING', // se calcula con ORS al recalcular (C35)
=======
        const precomputed = ROUTE_GEOMETRIES[`${seed.code}:${direction}`];
        const route = await Route.create({
          lineId: line.id,
          direction,
          ...(precomputed
            ? {
                geometry: precomputed.geometry,
                distanceM: precomputed.distanceM,
                estimatedDurationS: precomputed.estimatedDurationS,
                geometryStatus: 'READY',
              }
            : {
                geometryStatus: 'PENDING', // sin trazado precargado, se calcula con ORS (C35)
              }),
>>>>>>> origin/front/pasajero
        });
        for (const schedule of SCHEDULES) {
          await RouteSchedule.create({
            routeId: route.id,
            dayOfWeek: schedule.dayOfWeek,
            startTime: schedule.startTime,
            endTime: schedule.endTime,
          });
        }
        for (const [position, stop] of way.entries()) {
          await RouteStop.create({ routeId: route.id, stopId: stop.id, stopOrder: position + 1 });
        }
      }
    }
  }

  // --- Vehículos (al menos 10, RED-03) ---
  let vehicles = await Vehicle.findAll({ order: [['identifier', 'ASC']] });
  if (vehicles.length === 0) {
    vehicles = [];
    for (const [index, [identifier, plate]] of VEHICLES.entries()) {
      vehicles.push(
        await Vehicle.create({
          identifier,
          licensePlate: plate,
          linkCode: `VB-${String(index + 1).padStart(3, '0')}`,
          capacity: 30,
        }),
      );
    }
  }

  // --- Conductores y turnos de hoy con un viaje en curso (C44) ---
  if ((await Driver.count()) === 0) {
    const password = await hash(resolveSeedPassword('los conductores'));
    const admin = await User.findOne({ where: { role: 'ADMIN' } });
<<<<<<< HEAD
    const routes = await Route.findAll({ where: { direction: 'OUTBOUND' } });
=======
    const routes = await Route.scope('withGeometry').findAll({ where: { direction: 'OUTBOUND' } });
>>>>>>> origin/front/pasajero
    for (const [index, seed] of DRIVERS.entries()) {
      const user = await User.create({
        role: 'DRIVER',
        name: seed.name,
        email: seed.email,
        authProvider: 'EMAIL',
        passwordHash: password,
        verifiedAt: new Date(),
        termsAcceptedAt: new Date(),
      });
      await Driver.create({ userId: user.id, rut: seed.rut });
      await Preference.create({ userId: user.id });

      const shift = await Shift.create({
        driverId: user.id,
        vehicleId: vehicles[index].id,
        createdBy: admin.id,
        scheduledStart: todayAt(7, 0),
        scheduledEnd: todayAt(15, 0),
        actualStart: todayAt(7, 5),
        status: 'IN_PROGRESS',
      });
      const route = routes[index % routes.length];
      const lastPosition = STOPS[3 + index];
      const trip = await Trip.create({
        shiftId: shift.id,
        routeId: route.id,
        sequence: 1,
        scheduledStart: todayAt(7, 15),
        actualStart: todayAt(7, 18),
        status: 'IN_PROGRESS',
<<<<<<< HEAD
=======
        routeGeometry: route.geometry ?? null,
>>>>>>> origin/front/pasajero
        lastLatitude: lastPosition.latitude,
        lastLongitude: lastPosition.longitude,
        lastLocationAt: new Date(Date.now() - 60 * 1000),
      });
      // Copia de paraderos del viaje en curso (C03), como hará el inicio de
      // viaje de la Fase 6.
      const routeStops = await RouteStop.findAll({
        where: { routeId: route.id },
        order: [['stopOrder', 'ASC']],
      });
      for (const routeStop of routeStops) {
        await TripStop.create({
          tripId: trip.id,
          stopId: routeStop.stopId,
          stopOrder: routeStop.stopOrder,
        });
      }
    }
  }
}

export async function down() {
  // Los datos de prueba se conservan: nada se borra físicamente. Para
  // resembrar desde cero, borra el archivo SQLite y corre migrate + seed.
}
