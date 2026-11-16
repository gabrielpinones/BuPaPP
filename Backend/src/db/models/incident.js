import { DataTypes } from 'sequelize';
import { INCIDENT_STATUS, INCIDENT_TYPE, SEVERITY } from '../enums.js';

// Incidencia reportada por el conductor (C61, C73): avisa al admin, quien
// decide escalarla a los conductores del recorrido y a los pasajeros (C80);
// la incidencia guarda cuándo se avisó a cada grupo.
export function defineIncident(sequelize) {
  return sequelize.define(
    'Incident',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      driverId: { type: DataTypes.INTEGER, allowNull: false },
      vehicleId: { type: DataTypes.INTEGER, allowNull: false },
      tripId: { type: DataTypes.INTEGER, allowNull: true },
      reviewedBy: { type: DataTypes.INTEGER, allowNull: true },
      type: { type: DataTypes.ENUM(...INCIDENT_TYPE), allowNull: false },
      severity: { type: DataTypes.ENUM(...SEVERITY), allowNull: false },
      description: { type: DataTypes.TEXT, allowNull: false },
      photoUrl: { type: DataTypes.STRING, allowNull: true },
      status: {
        type: DataTypes.ENUM(...INCIDENT_STATUS),
        allowNull: false,
        defaultValue: 'OPEN',
      },
      adminNote: { type: DataTypes.TEXT, allowNull: true },
      reportedAt: { type: DataTypes.DATE, allowNull: false },
      reviewedAt: { type: DataTypes.DATE, allowNull: true },
      resolvedAt: { type: DataTypes.DATE, allowNull: true },
      driversNotifiedAt: { type: DataTypes.DATE, allowNull: true },
      passengersNotifiedAt: { type: DataTypes.DATE, allowNull: true },
    },
    { tableName: 'incidents', underscored: true, timestamps: false },
  );
}

export function associateIncident(models) {
  models.Incident.belongsTo(models.Driver, { foreignKey: 'driver_id' });
  models.Incident.belongsTo(models.Vehicle, { foreignKey: 'vehicle_id' });
  models.Incident.belongsTo(models.Trip, { foreignKey: 'trip_id' });
  models.Incident.belongsTo(models.User, { foreignKey: 'reviewed_by', as: 'reviewer' });
}
