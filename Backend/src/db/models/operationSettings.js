import { DataTypes } from 'sequelize';

// Parámetros operativos que el administrador ajusta en vivo (C04, C49, C51,
// C74). La columna updated_by se agrega en la Fase 1, cuando exista users.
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
    },
    {
      tableName: 'operation_settings',
      underscored: true,
      createdAt: false,
      updatedAt: true, // columna updated_at
    },
  );
}
