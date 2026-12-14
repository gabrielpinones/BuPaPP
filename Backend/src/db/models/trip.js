import { DataTypes } from 'sequelize';
import { TRIP_CANCEL_REASON, TRIP_END_REASON, TRIP_STATUS } from '../enums.js';

// Viaje (C55, C60, C62, C65): recorrido ordenado dentro de un turno. Copia
// la geometría al iniciar y guarda solo la última posición conocida (doc 7).
export function defineTrip(sequelize) {
  return sequelize.define(
    'Trip',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      shiftId: { type: DataTypes.INTEGER, allowNull: false },
      routeId: { type: DataTypes.INTEGER, allowNull: false },
      sequence: { type: DataTypes.INTEGER, allowNull: false },
      scheduledStart: { type: DataTypes.DATE, allowNull: false },
      actualStart: { type: DataTypes.DATE, allowNull: true },
      actualEnd: { type: DataTypes.DATE, allowNull: true },
      status: {
        type: DataTypes.ENUM(...TRIP_STATUS),
        allowNull: false,
        defaultValue: 'SCHEDULED',
      },
      endReason: { type: DataTypes.ENUM(...TRIP_END_REASON), allowNull: true },
      cancelReason: { type: DataTypes.ENUM(...TRIP_CANCEL_REASON), allowNull: true },
      reasonNote: { type: DataTypes.TEXT, allowNull: true },
      startDelayMin: { type: DataTypes.INTEGER, allowNull: true },
      arrivedTerminalAt: { type: DataTypes.DATE, allowNull: true },
      routeGeometry: { type: DataTypes.JSON, allowNull: true },
      lastLatitude: { type: DataTypes.DOUBLE, allowNull: true },
      lastLongitude: { type: DataTypes.DOUBLE, allowNull: true },
      lastLocationAt: { type: DataTypes.DATE, allowNull: true },
    },
    {
      tableName: 'trips',
      underscored: true,
      timestamps: false,
      // Igual que Route: la copia de la geometría solo la lee el seguimiento de
      // desvíos, que pide Trip.scope('withGeometry').
      defaultScope: { attributes: { exclude: ['routeGeometry'] } },
      scopes: { withGeometry: {} },
    },
  );
}

export function associateTrip(models) {
  models.Trip.belongsTo(models.Shift, { foreignKey: 'shift_id' });
  models.Trip.belongsTo(models.Route, { foreignKey: 'route_id' });
  models.Trip.hasMany(models.TripStop, { foreignKey: 'trip_id' });
  models.Trip.hasMany(models.TripDeviation, { foreignKey: 'trip_id' });
  models.Trip.hasMany(models.Linkage, { foreignKey: 'trip_id' });
  models.Trip.hasMany(models.Incident, { foreignKey: 'trip_id' });
}
