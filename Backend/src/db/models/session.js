import { DataTypes } from 'sequelize';

// Sesión de acceso (C15, C16): el JWT lleva el jti y el backend puede
// revocarla con revoked_at.
export function defineSession(sequelize) {
  return sequelize.define(
    'Session',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      userId: { type: DataTypes.INTEGER, allowNull: false },
      jti: { type: DataTypes.STRING, allowNull: false, unique: true },
      expiresAt: { type: DataTypes.DATE, allowNull: false },
      revokedAt: { type: DataTypes.DATE, allowNull: true },
      passwordVersion: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    },
    { tableName: 'sessions', underscored: true, timestamps: false },
  );
}

export function associateSession(models) {
  models.Session.belongsTo(models.User, { foreignKey: 'user_id' });
}
