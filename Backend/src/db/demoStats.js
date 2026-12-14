import { randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { DateTime } from 'luxon';
import { Op } from 'sequelize';
import { sequelize } from './connection.js';
import {
  Driver,
  Linkage,
  Preference,
  Route,
  RouteStop,
  Shift,
  StopRequest,
  Trip,
  TripStop,
  User,
  Vehicle,
} from './models/index.js';
import { BCRYPT_ROUNDS, BUSINESS_TIMEZONE } from '../config/constants.js';

// Datos de demostración para los gráficos del panel web (npm run seed:demo-stats):
// ~150 pasajeros con altas repartidas en los últimos 12 meses (tendencia
// creciente) y solicitudes de parada históricas ya cerradas.
//
// Encadenamiento válido: stop_requests exige una vinculación, y esta un viaje.
// Se crean turnos y viajes FINISHED pasados (3 por mes, antes de hoy) con el
// primer conductor y vehículo del seed sobre los recorridos de ida, con sus
// trip_stops PASSED; cada pasajero se vincula solo a viajes posteriores a su
// alta, la vinculación termina con el viaje (TRIP_FINISHED) y la solicitud
// queda CLOSED por STOP_PASSED en un paradero del recorrido.
//
// Idempotente: los pasajeros se buscan por correo (demo+NNN@voybus.cl) y el
// bloque de viajes y solicitudes se salta si algún pasajero demo ya tiene
// vinculaciones. Las claves son un hash bcrypt de un valor aleatorio que no se
// guarda: nadie entra con estas cuentas.

const PASSENGERS = 150;
const MONTHS = 12;
const SHIFT_DAYS = [5, 14, 23];
const EMAIL = (index) => `demo+${String(index).padStart(3, '0')}@voybus.cl`;
// Paraderos con más demanda (los del seed); el resto pesa 1.
const STOP_WEIGHTS = { P08: 6, P06: 5, P07: 4, P03: 4, P05: 3, P02: 2 };

// Generador determinista (mulberry32): la misma corrida da la misma forma.
function random(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function weightedPick(items, weightOf, rand) {
  const total = items.reduce((sum, item) => sum + weightOf(item), 0);
  let target = rand() * total;
  for (const item of items) {
    target -= weightOf(item);
    if (target < 0) return item;
  }
  return items[items.length - 1];
}

// Mes de alta de cada pasajero: peso lineal creciente (el mes más nuevo pesa ~4
// veces el más antiguo).
function signupMonths(rand) {
  const months = Array.from({ length: MONTHS }, (_, index) => index);
  return Array.from({ length: PASSENGERS }, () =>
    weightedPick(months, (month) => 1 + month * 0.3, rand),
  );
}

async function seedPassengers({ firstMonth, now, rand }) {
  const months = signupMonths(rand);
  const emails = months.map((_, index) => EMAIL(index + 1));
  const taken = new Set(
    (await User.findAll({ where: { email: emails }, attributes: ['email'] })).map(
      (user) => user.email,
    ),
  );
  const passwordHash = await bcrypt.hash(randomBytes(24).toString('hex'), BCRYPT_ROUNDS);
  let created = 0;
  await sequelize.transaction(async (transaction) => {
    for (const [index, month] of months.entries()) {
      if (taken.has(emails[index])) continue;
      const start = firstMonth.plus({ months: month });
      const end = DateTime.min(start.endOf('month'), DateTime.fromJSDate(now));
      const createdAt = new Date(start.toMillis() + rand() * (end.toMillis() - start.toMillis()));
      const user = await User.create(
        {
          role: 'PASSENGER',
          name: `Pasajero Demo ${String(index + 1).padStart(3, '0')}`,
          email: emails[index],
          authProvider: 'EMAIL',
          passwordHash,
          verifiedAt: createdAt,
          termsAcceptedAt: createdAt,
          createdAt,
        },
        { transaction },
      );
      await Preference.create({ userId: user.id }, { transaction });
      created += 1;
    }
  });
  return created;
}

// Turnos y viajes FINISHED pasados, con sus paraderos superados.
async function seedPastTrips({ firstMonth, today, driver, vehicle, admin, routes, transaction }) {
  const trips = [];
  for (let month = 0; month < MONTHS; month += 1) {
    for (const [slot, day] of SHIFT_DAYS.entries()) {
      const date = firstMonth.plus({ months: month }).set({ day });
      if (date >= today) continue;
      const at = (hour, minutes = 0) => date.set({ hour }).plus({ minutes }).toUTC().toJSDate();
      const shift = await Shift.create(
        {
          driverId: driver.userId,
          vehicleId: vehicle.id,
          createdBy: admin.id,
          scheduledStart: at(8),
          scheduledEnd: at(12),
          actualStart: at(8, 2),
          actualEnd: at(11, 50),
          status: 'FINISHED',
          startDelayMin: 0,
        },
        { transaction },
      );
      const route = routes[(month + slot) % routes.length];
      const trip = await Trip.create(
        {
          shiftId: shift.id,
          routeId: route.id,
          sequence: 1,
          scheduledStart: at(8, 15),
          actualStart: at(8, 16),
          actualEnd: at(9, 10),
          status: 'FINISHED',
          endReason: 'TERMINAL_REACHED',
          startDelayMin: 1,
          arrivedTerminalAt: at(9, 5),
        },
        { transaction },
      );
      const stops = route.RouteStops.slice().sort((a, b) => a.stopOrder - b.stopOrder);
      for (const routeStop of stops) {
        await TripStop.create(
          {
            tripId: trip.id,
            stopId: routeStop.stopId,
            stopOrder: routeStop.stopOrder,
            passStatus: 'PASSED',
            passedAt: at(8, 16 + routeStop.stopOrder * 8),
          },
          { transaction },
        );
      }
      trips.push({ trip, stops });
    }
  }
  return trips;
}

async function seedRequests({ firstMonth, today, rand }) {
  const passengers = await User.findAll({
    where: { email: { [Op.like]: 'demo+%@voybus.cl' }, role: 'PASSENGER' },
    order: [['id', 'ASC']],
  });
  const linked = await Linkage.count({ where: { userId: passengers.map((user) => user.id) } });
  if (linked > 0) return { skipped: 'ya hay vinculaciones de pasajeros demo' };

  const driver = await Driver.findOne({ order: [['userId', 'ASC']] });
  const vehicle = await Vehicle.findOne({ order: [['identifier', 'ASC']] });
  const admin = await User.findOne({ where: { role: 'ADMIN' }, order: [['id', 'ASC']] });
  const routes = await Route.findAll({
    where: { direction: 'OUTBOUND', isActive: true },
    include: [{ model: RouteStop, required: true, include: ['Stop'] }],
    order: [['id', 'ASC']],
  });
  if (!driver || !vehicle || !admin || routes.length === 0) {
    return {
      skipped: 'falta el catálogo del seed (npm run seed): conductor, vehículo o recorrido',
    };
  }

  return sequelize.transaction(async (transaction) => {
    const trips = await seedPastTrips({
      firstMonth,
      today,
      driver,
      vehicle,
      admin,
      routes,
      transaction,
    });
    let requests = 0;
    for (const passenger of passengers) {
      const available = trips.filter(({ trip }) => trip.scheduledStart > passenger.createdAt);
      const wanted = Math.min(available.length, Math.floor(rand() * 4)); // 0 a 3
      const chosen = available.sort(() => rand() - 0.5).slice(0, wanted);
      for (const { trip, stops } of chosen) {
        const linkedAt = new Date(trip.actualStart.getTime() + rand() * 10 * 60000);
        const linkage = await Linkage.create(
          {
            tripId: trip.id,
            userId: passenger.id,
            method: rand() < 0.7 ? 'QR' : 'CODE',
            linkedAt,
            unlinkedAt: trip.actualEnd,
            endReason: 'TRIP_FINISHED',
          },
          { transaction },
        );
        // El primer paradero es el de subida: se pide bajar en uno posterior.
        const target = weightedPick(
          stops.slice(1),
          (routeStop) => STOP_WEIGHTS[routeStop.Stop.code] ?? 1,
          rand,
        );
        const requestedAt = new Date(linkedAt.getTime() + 60000);
        await StopRequest.create(
          {
            linkageId: linkage.id,
            stopId: target.stopId,
            status: 'CLOSED',
            closeReason: 'STOP_PASSED',
            idempotencyKey: randomUUID(),
            requestedAt,
            closedAt: new Date(Math.min(requestedAt.getTime() + 20 * 60000, trip.actualEnd)),
          },
          { transaction },
        );
        requests += 1;
      }
    }
    return { trips: trips.length, requests };
  });
}

export async function seedDemoStats({ now = new Date(), seed = 2026 } = {}) {
  const rand = random(seed);
  const thisMonth = DateTime.fromJSDate(now).setZone(BUSINESS_TIMEZONE).startOf('month');
  const firstMonth = thisMonth.minus({ months: MONTHS - 1 });
  const today = DateTime.fromJSDate(now).setZone(BUSINESS_TIMEZONE).startOf('day');
  const passengers = await seedPassengers({ firstMonth, now, rand });
  const activity = await seedRequests({ firstMonth, today, rand });
  return { passengers, ...activity };
}
