import { DataTypes } from 'sequelize';
import { VEHICLE_STATUS } from '../enums.js';

// Historial de cambios de estado de un vehículo (C58, C59): quién lo cambió,
// durante qué turno y por qué. El motivo es opcional a nivel de datos; la
// regla de los 10 caracteres (C58) se valida en la API según el rol.
export function defineVehicleStatusChange(sequelize) {
  return sequelize.define(
    'VehicleStatusChange',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      vehicleId: { type: DataTypes.INTEGER, allowNull: false },
      changedBy: { type: DataTypes.INTEGER, allowNull: false },
      shiftId: { type: DataTypes.INTEGER, allowNull: true },
      fromStatus: { type: DataTypes.ENUM(...VEHICLE_STATUS), allowNull: false },
      toStatus: { type: DataTypes.ENUM(...VEHICLE_STATUS), allowNull: false },
      reason: { type: DataTypes.TEXT, allowNull: true },
      changedAt: { type: DataTypes.DATE, allowNull: false },
    },
    { tableName: 'vehicle_status_changes', underscored: true, timestamps: false },
  );
}

export function associateVehicleStatusChange(models) {
  models.VehicleStatusChange.belongsTo(models.Vehicle, { foreignKey: 'vehicle_id' });
  models.VehicleStatusChange.belongsTo(models.User, { foreignKey: 'changed_by' });
  models.VehicleStatusChange.belongsTo(models.Shift, { foreignKey: 'shift_id' });
}
