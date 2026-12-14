import { DataTypes } from 'sequelize';

// Sesión de invitado (C06): sin registro; expira y deja de recibir avisos.
export function defineGuestSession(sequelize) {
  return sequelize.define(
    'GuestSession',
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
      lastSeenAt: { type: DataTypes.DATE, allowNull: false },
      expiresAt: { type: DataTypes.DATE, allowNull: false },
    },
    { tableName: 'guest_sessions', underscored: true, createdAt: true, updatedAt: false },
  );
}

export function associateGuestSession(models) {
  models.GuestSession.hasMany(models.PushToken, { foreignKey: 'guest_session_id' });
  models.GuestSession.hasMany(models.Linkage, { foreignKey: 'guest_session_id' });
  models.GuestSession.hasMany(models.Notification, { foreignKey: 'guest_session_id' });
}
