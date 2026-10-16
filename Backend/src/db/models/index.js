import { sequelize } from '../connection.js';
import { defineUser, associateUser } from './user.js';
import { defineSession, associateSession } from './session.js';
import { definePreference, associatePreference } from './preference.js';
import { defineVerificationToken, associateVerificationToken } from './verificationToken.js';
import { definePushToken, associatePushToken } from './pushToken.js';
import { defineDriver, associateDriver } from './driver.js';
import { defineGuestSession, associateGuestSession } from './guestSession.js';
import { defineFavoriteLine, associateFavoriteLine } from './favoriteLine.js';
import { defineFavoriteStop, associateFavoriteStop } from './favoriteStop.js';
import { defineLine, associateLine } from './line.js';
import { defineRoute, associateRoute } from './route.js';
import { defineRouteSchedule, associateRouteSchedule } from './routeSchedule.js';
import { defineStop, associateStop } from './stop.js';
import { defineRouteStop, associateRouteStop } from './routeStop.js';
import { defineVehicle, associateVehicle } from './vehicle.js';
import { defineVehicleStatusChange, associateVehicleStatusChange } from './vehicleStatusChange.js';
import { defineShift, associateShift } from './shift.js';
import { defineTrip, associateTrip } from './trip.js';
import { defineTripStop, associateTripStop } from './tripStop.js';
import { defineTripDeviation, associateTripDeviation } from './tripDeviation.js';
import { defineIncident, associateIncident } from './incident.js';
import { defineLinkage, associateLinkage } from './linkage.js';
import { defineStopRequest, associateStopRequest } from './stopRequest.js';
import { defineNotification, associateNotification } from './notification.js';
import { defineOperationSettings, associateOperationSettings } from './operationSettings.js';

// Registro central de modelos (diagrama 7, 25 tablas). Cada modelo define su
// estructura y expone su associate(models); las asociaciones se enlazan al
// final, cuando todos los modelos ya existen.
export const User = defineUser(sequelize);
export const Session = defineSession(sequelize);
export const Preference = definePreference(sequelize);
export const VerificationToken = defineVerificationToken(sequelize);
export const PushToken = definePushToken(sequelize);
export const Driver = defineDriver(sequelize);
export const GuestSession = defineGuestSession(sequelize);
export const FavoriteLine = defineFavoriteLine(sequelize);
export const FavoriteStop = defineFavoriteStop(sequelize);
export const Line = defineLine(sequelize);
export const Route = defineRoute(sequelize);
export const RouteSchedule = defineRouteSchedule(sequelize);
export const Stop = defineStop(sequelize);
export const RouteStop = defineRouteStop(sequelize);
export const Vehicle = defineVehicle(sequelize);
export const VehicleStatusChange = defineVehicleStatusChange(sequelize);
export const Shift = defineShift(sequelize);
export const Trip = defineTrip(sequelize);
export const TripStop = defineTripStop(sequelize);
export const TripDeviation = defineTripDeviation(sequelize);
export const Incident = defineIncident(sequelize);
export const Linkage = defineLinkage(sequelize);
export const StopRequest = defineStopRequest(sequelize);
export const Notification = defineNotification(sequelize);
export const OperationSettings = defineOperationSettings(sequelize);

const models = {
  User,
  Session,
  Preference,
  VerificationToken,
  PushToken,
  Driver,
  GuestSession,
  FavoriteLine,
  FavoriteStop,
  Line,
  Route,
  RouteSchedule,
  Stop,
  RouteStop,
  Vehicle,
  VehicleStatusChange,
  Shift,
  Trip,
  TripStop,
  TripDeviation,
  Incident,
  Linkage,
  StopRequest,
  Notification,
  OperationSettings,
};

for (const associate of [
  associateUser,
  associateSession,
  associatePreference,
  associateVerificationToken,
  associatePushToken,
  associateDriver,
  associateGuestSession,
  associateFavoriteLine,
  associateFavoriteStop,
  associateLine,
  associateRoute,
  associateRouteSchedule,
  associateStop,
  associateRouteStop,
  associateVehicle,
  associateVehicleStatusChange,
  associateShift,
  associateTrip,
  associateTripStop,
  associateTripDeviation,
  associateIncident,
  associateLinkage,
  associateStopRequest,
  associateNotification,
  associateOperationSettings,
]) {
  associate(models);
}

export { sequelize };
