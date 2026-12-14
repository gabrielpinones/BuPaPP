import { DataTypes } from 'sequelize';
import { VEHICLE_STATUS } from '../enums.js';

// Vehículo (C45, C58, C59): link_code único y regenerable que va en el QR
// del vínculo; el estado lo cambia el conductor y solo el admin lo devuelve
// a operativo o lo pone en mantenimiento.
export function defineVehicle(sequelize) {
  return sequelize.define(
    'Vehicle',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      identifier: { type: DataTypes.STRING, allowNull: false, unique: true }, // número interno
      licensePlate: { type: DataTypes.STRING, allowNull: false, unique: true },
      linkCode: { type: DataTypes.STRING, allowNull: false, unique: true },
      capacity: { type: DataTypes.INTEGER, allowNull: false },
      status: {
        type: DataTypes.ENUM(...VEHICLE_STATUS),
        allowNull: false,
        defaultValue: 'OPERATIONAL',
      },
      isEnabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    { tableName: 'vehicles', underscored: true, timestamps: false },
  );
}

export function associateVehicle(models) {
  models.Vehicle.hasMany(models.Shift, { foreignKey: 'vehicle_id' });
  models.Vehicle.hasMany(models.VehicleStatusChange, { foreignKey: 'vehicle_id' });
  models.Vehicle.hasMany(models.Incident, { foreignKey: 'vehicle_id' });
}
