import { DataTypes } from 'sequelize';
import { LINK_END_REASON, LINK_METHOD } from '../enums.js';

// Vinculación de un pasajero (cuenta o invitado) con el viaje en curso de
// un vehículo (C45, C46, C47): solo por QR o código manual. La migración
// impone el CHECK de propietario único y el índice parcial de una sola
// vinculación activa por pasajero.
export function defineLinkage(sequelize) {
  return sequelize.define(
    'Linkage',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      tripId: { type: DataTypes.INTEGER, allowNull: false },
      userId: { type: DataTypes.INTEGER, allowNull: true },
      guestSessionId: { type: DataTypes.UUID, allowNull: true },
      method: { type: DataTypes.ENUM(...LINK_METHOD), allowNull: false },
      linkedAt: { type: DataTypes.DATE, allowNull: false },
      unlinkedAt: { type: DataTypes.DATE, allowNull: true },
      endReason: { type: DataTypes.ENUM(...LINK_END_REASON), allowNull: true },
    },
    { tableName: 'linkages', underscored: true, timestamps: false },
  );
}

export function associateLinkage(models) {
  models.Linkage.belongsTo(models.Trip, { foreignKey: 'trip_id' });
  models.Linkage.belongsTo(models.User, { foreignKey: 'user_id' });
  models.Linkage.belongsTo(models.GuestSession, { foreignKey: 'guest_session_id' });
  models.Linkage.hasMany(models.StopRequest, { foreignKey: 'linkage_id' });
}
