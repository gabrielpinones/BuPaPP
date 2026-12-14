import { DataTypes } from 'sequelize';
import { THEME } from '../enums.js';

// Preferencias del usuario (C27, C28, C29): idioma fijo en español y avisos
// configurables agrupados por rol.
export function definePreference(sequelize) {
  return sequelize.define(
    'Preference',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      userId: { type: DataTypes.INTEGER, allowNull: false, unique: true },
      language: { type: DataTypes.STRING, allowNull: false, defaultValue: 'es' }, // C28
      theme: { type: DataTypes.ENUM(...THEME), allowNull: false, defaultValue: 'AUTO' },
      notificationsByType: { type: DataTypes.JSON, allowNull: false, defaultValue: {} },
    },
    { tableName: 'preferences', underscored: true, createdAt: false, updatedAt: true },
  );
}

export function associatePreference(models) {
  models.Preference.belongsTo(models.User, { foreignKey: 'user_id' });
}
