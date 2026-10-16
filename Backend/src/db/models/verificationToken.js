import { DataTypes } from 'sequelize';
import { CHANNEL, TOKEN_TYPE } from '../enums.js';

// Token de verificación y recuperación (C07, C12, C20): correo, teléfono,
// contraseña, cambio de correo y activación de cuenta de conductor. Solo se
// guarda el hash del token; el código SMS nunca sale del backend.
export function defineVerificationToken(sequelize) {
  return sequelize.define(
    'VerificationToken',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      userId: { type: DataTypes.INTEGER, allowNull: false },
      type: { type: DataTypes.ENUM(...TOKEN_TYPE), allowNull: false },
      channel: { type: DataTypes.ENUM(...CHANNEL), allowNull: false },
      tokenHash: { type: DataTypes.STRING, allowNull: false },
      pendingValue: { type: DataTypes.STRING, allowNull: true }, // p. ej. nuevo correo
      attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      expiresAt: { type: DataTypes.DATE, allowNull: false },
      usedAt: { type: DataTypes.DATE, allowNull: true },
    },
    // created_at se agregó en la migración 007 (reenvío a los 60 s, C10/C12);
    // no estaba en el diagrama 7.
    { tableName: 'verification_tokens', underscored: true, createdAt: true, updatedAt: false },
  );
}

export function associateVerificationToken(models) {
  models.VerificationToken.belongsTo(models.User, { foreignKey: 'user_id' });
}
