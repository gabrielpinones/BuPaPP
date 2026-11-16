import { DataTypes } from 'sequelize';

// Parámetros operativos que el administrador ajusta en vivo (C04, C49, C51,
// C74). Sin link_max_distance_m: el CEO rechazó la validación de cercanía
// del pasajero (C46). updated_by apunta al admin que hizo el último cambio.
export function defineOperationSettings(sequelize) {
  return sequelize.define(
    'OperationSettings',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      toleranceMinutes: { type: DataTypes.INTEGER, allowNull: false },
      staleLocationSeconds: { type: DataTypes.INTEGER, allowNull: false },
      lostLocationSeconds: { type: DataTypes.INTEGER, allowNull: false },
      stopPassRadiusM: { type: DataTypes.INTEGER, allowNull: false },
      minRequestDistanceM: { type: DataTypes.INTEGER, allowNull: false },
      updatedBy: { type: DataTypes.INTEGER, allowNull: true },
    },
    {
      tableName: 'operation_settings',
      underscored: true,
      createdAt: false,
      updatedAt: true, // columna updated_at
    },
  );
}

export function associateOperationSettings(models) {
  models.OperationSettings.belongsTo(models.User, { foreignKey: 'updated_by' });
}
