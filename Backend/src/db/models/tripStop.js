import { DataTypes } from 'sequelize';
import { PASS_STATUS } from '../enums.js';

// Copia de los paraderos del recorrido al iniciar el viaje (C03): registra
// cuáles fueron superados y permite al admin revisar los sin registro.
export function defineTripStop(sequelize) {
  return sequelize.define(
    'TripStop',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      tripId: { type: DataTypes.INTEGER, allowNull: false },
      stopId: { type: DataTypes.INTEGER, allowNull: false },
      stopOrder: { type: DataTypes.INTEGER, allowNull: false },
      passStatus: {
        type: DataTypes.ENUM(...PASS_STATUS),
        allowNull: false,
        defaultValue: 'PENDING',
      },
      passedAt: { type: DataTypes.DATE, allowNull: true },
      reviewedBy: { type: DataTypes.INTEGER, allowNull: true },
      reviewedAt: { type: DataTypes.DATE, allowNull: true },
    },
    { tableName: 'trip_stops', underscored: true, timestamps: false },
  );
}

export function associateTripStop(models) {
  models.TripStop.belongsTo(models.Trip, { foreignKey: 'trip_id' });
  models.TripStop.belongsTo(models.Stop, { foreignKey: 'stop_id' });
  models.TripStop.belongsTo(models.User, { foreignKey: 'reviewed_by', as: 'reviewer' });
}
