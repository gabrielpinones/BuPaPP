import { DataTypes } from 'sequelize';
import { NOTIFICATION_RELATED_TYPES, NOTIFICATION_TYPE } from '../enums.js';

// Aviso para un usuario o invitado (C80 a C86): dedup_key evita duplicados
// por destinatario y related_type + related_id apuntan a la entidad origen
// (viaje, línea, turno, vehículo o incidencia) sin clave foránea polimórfica.
export function defineNotification(sequelize) {
  return sequelize.define(
    'Notification',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      userId: { type: DataTypes.INTEGER, allowNull: true },
      guestSessionId: { type: DataTypes.UUID, allowNull: true },
      type: { type: DataTypes.ENUM(...NOTIFICATION_TYPE), allowNull: false },
      message: { type: DataTypes.TEXT, allowNull: false },
      payload: { type: DataTypes.JSON, allowNull: false, defaultValue: {} },
      relatedType: {
        type: DataTypes.STRING,
        allowNull: false,
        validate: { isIn: [NOTIFICATION_RELATED_TYPES] },
      },
      relatedId: { type: DataTypes.INTEGER, allowNull: false },
      dedupKey: { type: DataTypes.STRING, allowNull: true },
      readAt: { type: DataTypes.DATE, allowNull: true },
    },
    { tableName: 'notifications', underscored: true, createdAt: true, updatedAt: false },
  );
}

export function associateNotification(models) {
  models.Notification.belongsTo(models.User, { foreignKey: 'user_id' });
  models.Notification.belongsTo(models.GuestSession, { foreignKey: 'guest_session_id' });
}
