import { DataTypes } from 'sequelize';
import { PLATFORM } from '../enums.js';

// Token de Expo Push (C02): pertenece a un usuario o a una sesión de
// invitado, nunca a ambos (CHECK en la migración).
export function definePushToken(sequelize) {
  return sequelize.define(
    'PushToken',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      userId: { type: DataTypes.INTEGER, allowNull: true },
      guestSessionId: { type: DataTypes.UUID, allowNull: true },
      sessionId: { type: DataTypes.INTEGER, allowNull: true }, // sesión que lo registró
      token: { type: DataTypes.STRING, allowNull: false, unique: true },
      platform: { type: DataTypes.ENUM(...PLATFORM), allowNull: false },
      lastSeenAt: { type: DataTypes.DATE, allowNull: false },
    },
    { tableName: 'push_tokens', underscored: true, timestamps: false },
  );
}

export function associatePushToken(models) {
  models.PushToken.belongsTo(models.User, { foreignKey: 'user_id' });
  models.PushToken.belongsTo(models.GuestSession, { foreignKey: 'guest_session_id' });
}
