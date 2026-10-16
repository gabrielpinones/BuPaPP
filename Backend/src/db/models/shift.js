import { DataTypes } from 'sequelize';
import { SHIFT_STATUS } from '../enums.js';

// Turno (C62, C64): bloque de trabajo de un conductor con un vehículo,
// creado por un admin, con atraso de inicio y término anticipado.
export function defineShift(sequelize) {
  return sequelize.define(
    'Shift',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      driverId: { type: DataTypes.INTEGER, allowNull: false },
      vehicleId: { type: DataTypes.INTEGER, allowNull: false },
      createdBy: { type: DataTypes.INTEGER, allowNull: false },
      scheduledStart: { type: DataTypes.DATE, allowNull: false },
      scheduledEnd: { type: DataTypes.DATE, allowNull: false },
      actualStart: { type: DataTypes.DATE, allowNull: true },
      actualEnd: { type: DataTypes.DATE, allowNull: true },
      status: {
        type: DataTypes.ENUM(...SHIFT_STATUS),
        allowNull: false,
        defaultValue: 'SCHEDULED',
      },
      startDelayMin: { type: DataTypes.INTEGER, allowNull: true },
      endedEarly: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      justification: { type: DataTypes.TEXT, allowNull: true },
    },
    { tableName: 'shifts', underscored: true, timestamps: false },
  );
}

export function associateShift(models) {
  models.Shift.belongsTo(models.Driver, { foreignKey: 'driver_id' });
  models.Shift.belongsTo(models.Vehicle, { foreignKey: 'vehicle_id' });
  models.Shift.belongsTo(models.User, { foreignKey: 'created_by', as: 'creator' });
  models.Shift.hasMany(models.Trip, { foreignKey: 'shift_id' });
  models.Shift.hasMany(models.VehicleStatusChange, { foreignKey: 'shift_id' });
}
