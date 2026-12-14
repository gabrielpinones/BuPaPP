import { DataTypes } from 'sequelize';
import { CLOSE_REASON, REQUEST_STATUS } from '../enums.js';

// Solicitud de parada de una vinculación (C48, C50, C52): se cancela solo
// mientras está SENT y hay una sola solicitud abierta por vinculación
// (índice parcial en la migración). La clave de idempotencia evita duplicar
// solicitudes por reintentos del cliente (C50) y es única por vinculación
// (índice de la migración 012).
export function defineStopRequest(sequelize) {
  return sequelize.define(
    'StopRequest',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      linkageId: { type: DataTypes.INTEGER, allowNull: false },
      stopId: { type: DataTypes.INTEGER, allowNull: false },
      status: {
        type: DataTypes.ENUM(...REQUEST_STATUS),
        allowNull: false,
        defaultValue: 'SENT',
      },
      closeReason: { type: DataTypes.ENUM(...CLOSE_REASON), allowNull: true },
      idempotencyKey: { type: DataTypes.STRING, allowNull: true },
      requestedAt: { type: DataTypes.DATE, allowNull: false },
      closedAt: { type: DataTypes.DATE, allowNull: true },
    },
    { tableName: 'stop_requests', underscored: true, timestamps: false },
  );
}

export function associateStopRequest(models) {
  models.StopRequest.belongsTo(models.Linkage, { foreignKey: 'linkage_id' });
  models.StopRequest.belongsTo(models.Stop, { foreignKey: 'stop_id' });
}
