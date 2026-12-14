import { DataTypes } from 'sequelize';

// Desvío del recorrido durante un viaje (C78): cuándo empezó, cuándo
// terminó y la máxima distancia alcanzada respecto de la ruta.
export function defineTripDeviation(sequelize) {
  return sequelize.define(
    'TripDeviation',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      tripId: { type: DataTypes.INTEGER, allowNull: false },
      startedAt: { type: DataTypes.DATE, allowNull: false },
      endedAt: { type: DataTypes.DATE, allowNull: true },
      maxDistanceM: { type: DataTypes.INTEGER, allowNull: false },
    },
    { tableName: 'trip_deviations', underscored: true, timestamps: false },
  );
}

export function associateTripDeviation(models) {
  models.TripDeviation.belongsTo(models.Trip, { foreignKey: 'trip_id' });
}
