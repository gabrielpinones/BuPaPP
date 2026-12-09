// Simulador de vehículos en viaje (C44): mueve los viajes en curso sembrados
<<<<<<< HEAD
// por la polilínea de paraderos de su recorrido y envía lotes de GPS con el
// login real de cada conductor, para demos y pruebas de tiempo real.
=======
// por el trazado de su recorrido (o la polilínea de paraderos si no tiene
// geometría) y envía lotes de GPS con el login real de cada conductor, para
// demos y pruebas de tiempo real.
>>>>>>> origin/front/pasajero
//
// Requisitos: API corriendo (npm run dev) y la misma ADMIN_SEED_PASSWORD con
// que se sembró (los conductores del seed comparten esa clave). Sin ella, la
// contraseña aleatoria del seed solo se mostró al sembrar y no es reutilizable.
//
// Variables: API_URL (http://localhost:3000), SIMULATE_INTERVAL_MS (3000),
// SIMULATE_STEP_M (25).
import { connectDatabase, sequelize } from '../src/db/connection.js';
<<<<<<< HEAD
import { Driver, RouteStop, Shift, Stop, Trip, User } from '../src/db/models/index.js';
=======
import { Driver, Route, RouteStop, Shift, Stop, Trip, User } from '../src/db/models/index.js';
>>>>>>> origin/front/pasajero
import { env } from '../src/config/env.js';

const API_URL = process.env.API_URL ?? 'http://localhost:3000';
const INTERVAL_MS = Number.parseInt(process.env.SIMULATE_INTERVAL_MS ?? '3000', 10);
const STEP_M = Number.parseFloat(process.env.SIMULATE_STEP_M ?? '25');

function polylineLength(points) {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) total += points[i].distFromPrev;
  return total;
}

<<<<<<< HEAD
// Punto a `distanceM` del inicio de la polilínea (lista de paraderos).
=======
const isLineString = (geometry) =>
  geometry?.type === 'LineString' &&
  Array.isArray(geometry.coordinates) &&
  geometry.coordinates.length >= 2;

// Punto a `distanceM` del inicio de la polilínea.
>>>>>>> origin/front/pasajero
function interpolate(points, distanceM) {
  let remaining = distanceM;
  for (let i = 1; i < points.length; i += 1) {
    const segment = points[i].distFromPrev;
    if (remaining <= segment) {
      const t = segment === 0 ? 0 : remaining / segment;
      return {
        latitude: points[i - 1].latitude + (points[i].latitude - points[i - 1].latitude) * t,
        longitude: points[i - 1].longitude + (points[i].longitude - points[i - 1].longitude) * t,
      };
    }
    remaining -= segment;
  }
  const last = points[points.length - 1];
  return { latitude: last.latitude, longitude: last.longitude };
}

async function api(path, { method = 'GET', token, body } = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

async function main() {
  if (!env.ADMIN_SEED_PASSWORD) {
    console.error(
      'Se necesita ADMIN_SEED_PASSWORD (la misma con que se ejecutó npm run seed) para iniciar sesión como conductores.',
    );
    process.exit(1);
  }

  await connectDatabase();
<<<<<<< HEAD
  const trips = await Trip.findAll({
=======
  const trips = await Trip.scope('withGeometry').findAll({
>>>>>>> origin/front/pasajero
    where: { status: 'IN_PROGRESS' },
    include: [
      {
        model: Shift,
        required: true,
        include: [{ model: Driver, required: true, include: [{ model: User, required: true }] }],
      },
    ],
    order: [['id', 'ASC']],
  });
  if (trips.length === 0) {
    console.error('No hay viajes en curso: ejecuta npm run seed antes de simular.');
    await sequelize.close();
    process.exit(1);
  }

  // Estado por vehículo: token, polilínea del recorrido y avance en metros.
  const vehicles = [];
  for (const trip of trips) {
<<<<<<< HEAD
    const routeStops = await RouteStop.findAll({
      where: { routeId: trip.routeId },
      order: [['stopOrder', 'ASC']],
      include: [{ model: Stop, required: true }],
    });
    if (routeStops.length < 2) {
      console.warn(`Viaje ${trip.id}: su recorrido no tiene paraderos suficientes; se omite.`);
      continue;
    }
    const points = routeStops.map((routeStop) => ({
      latitude: routeStop.Stop.latitude,
      longitude: routeStop.Stop.longitude,
      distFromPrev: 0,
    }));
=======
    let geometry = trip.routeGeometry;
    if (!isLineString(geometry)) {
      geometry = (await Route.scope('withGeometry').findByPk(trip.routeId))?.geometry;
    }

    let points;
    let sourceLabel;
    if (isLineString(geometry)) {
      points = geometry.coordinates.map(([longitude, latitude]) => ({
        latitude,
        longitude,
        distFromPrev: 0,
      }));
      sourceLabel = 'trazado';
    } else {
      const routeStops = await RouteStop.findAll({
        where: { routeId: trip.routeId },
        order: [['stopOrder', 'ASC']],
        include: [{ model: Stop, required: true }],
      });
      if (routeStops.length < 2) {
        console.warn(`Viaje ${trip.id}: su recorrido no tiene paraderos suficientes; se omite.`);
        continue;
      }
      points = routeStops.map((routeStop) => ({
        latitude: routeStop.Stop.latitude,
        longitude: routeStop.Stop.longitude,
        distFromPrev: 0,
      }));
      sourceLabel = 'polilínea de paraderos';
    }
>>>>>>> origin/front/pasajero
    for (let i = 1; i < points.length; i += 1) {
      const prev = points[i - 1];
      const current = points[i];
      const dx =
        (current.longitude - prev.longitude) * 111320 * Math.cos((prev.latitude * Math.PI) / 180);
      const dy = (current.latitude - prev.latitude) * 111320;
      current.distFromPrev = Math.hypot(dx, dy);
    }

    const email = trip.Shift.Driver.User.email;
    const login = await api('/api/v1/auth/login', {
      method: 'POST',
      body: { identifier: email, password: env.ADMIN_SEED_PASSWORD },
    });
    if (login.status !== 200 || !login.data.token) {
      console.error(
        `No se pudo iniciar sesión como ${email} (HTTP ${login.status}). ¿Cambió la clave desde el seed?`,
      );
      await sequelize.close();
      process.exit(1);
    }
<<<<<<< HEAD
=======
    const lengthM = polylineLength(points);
>>>>>>> origin/front/pasajero
    vehicles.push({
      tripId: trip.id,
      driver: trip.Shift.Driver.User.name,
      token: login.data.token,
      points,
<<<<<<< HEAD
      lengthM: polylineLength(points),
      distanceM: 0,
    });
    console.log(
      `Viaje ${trip.id} (${email}): polilínea de ${Math.round(polylineLength(points))} m.`,
    );
=======
      lengthM,
      distanceM: 0,
    });
    console.log(`Viaje ${trip.id} (${email}): ${sourceLabel} de ${Math.round(lengthM)} m.`);
>>>>>>> origin/front/pasajero
  }

  if (vehicles.length === 0) {
    await sequelize.close();
    process.exit(1);
  }

  console.log(
    `Simulando ${vehicles.length} vehículo(s) cada ${INTERVAL_MS} ms (+${STEP_M} m); Ctrl+C para terminar.`,
  );
  process.on('SIGINT', async () => {
    console.log('\nSimulación detenida.');
    await sequelize.close();
    process.exit(0);
  });
  const timer = setInterval(async () => {
    for (const vehicle of vehicles) {
      vehicle.distanceM = (vehicle.distanceM + STEP_M) % vehicle.lengthM;
      const position = interpolate(vehicle.points, vehicle.distanceM);
      const { status, data } = await api(`/api/v1/driver/trips/${vehicle.tripId}/locations`, {
        method: 'POST',
        token: vehicle.token,
        body: {
          locations: [{ ...position, accuracyM: 5, recordedAt: new Date().toISOString() }],
        },
      });
      if (status === 409) {
        console.log(`Viaje ${vehicle.tripId}: ya no está en curso; se deja de simular.`);
        vehicles.splice(vehicles.indexOf(vehicle), 1);
      } else if (status !== 200) {
        console.error(`Viaje ${vehicle.tripId}: HTTP ${status} ${JSON.stringify(data)}`);
      } else if (data.passed.length > 0 || data.unregistered.length > 0) {
        console.log(
          `Viaje ${vehicle.tripId}: superó ${data.passed.map((s) => s.code).join(', ') || '—'}` +
            (data.unregistered.length > 0
              ? ` · sin registro: ${data.unregistered.map((s) => s.code).join(', ')}`
              : ''),
        );
      }
    }
    if (vehicles.length === 0) {
      clearInterval(timer);
      console.log('No quedan viajes en curso: fin de la simulación.');
      await sequelize.close();
      process.exit(0);
    }
  }, INTERVAL_MS);
}

main().catch(async (err) => {
  console.error(`Error en el simulador: ${err.message}`);
  await sequelize.close().catch(() => {});
  process.exit(1);
});
