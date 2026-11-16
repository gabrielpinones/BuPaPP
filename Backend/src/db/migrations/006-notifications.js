import { DataTypes, Op } from 'sequelize';
import { NOTIFICATION_TYPE } from '../enums.js';

// Bloque avisos (diagrama 7): notificaciones para usuarios e invitados,
// con deduplicación por dedup_key (C83) y referencia polimórfica
// related_type + related_id a viaje, línea, turno, vehículo o incidencia.

const RESTRICT = { onUpdate: 'CASCADE', onDelete: 'RESTRICT' };

export async function up({ context: queryInterface }) {
  await queryInterface.createTable('notifications', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      ...RESTRICT,
    },
    guest_session_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: { model: 'guest_sessions', key: 'id' },
      ...RESTRICT,
    },
    type: { type: DataTypes.ENUM(...NOTIFICATION_TYPE), allowNull: false },
    message: { type: DataTypes.TEXT, allowNull: false },
    payload: { type: DataTypes.JSON, allowNull: false }, // qué cambió
    related_type: { type: DataTypes.STRING, allowNull: false },
    related_id: { type: DataTypes.INTEGER, allowNull: false },
    dedup_key: { type: DataTypes.STRING, allowNull: true }, // C83
    created_at: { type: DataTypes.DATE, allowNull: false },
    read_at: { type: DataTypes.DATE, allowNull: true },
  });

  await queryInterface.addConstraint('notifications', {
    fields: ['user_id', 'guest_session_id'],
    type: 'check',
    name: 'chk_notifications_exactly_one_owner',
    where: {
      [Op.or]: [
        { [Op.and]: [{ user_id: { [Op.ne]: null } }, { guest_session_id: null }] },
        { [Op.and]: [{ user_id: null }, { guest_session_id: { [Op.ne]: null } }] },
      ],
    },
  });

  // C83: no duplicar avisos por destinatario. Con dedup_key null la pareja
  // no colisiona (NULL no es igual a NULL) y el aviso puede repetirse.
  await queryInterface.addIndex('notifications', {
    fields: ['user_id', 'dedup_key'],
    unique: true,
    name: 'uq_notifications_user_dedup',
  });
  await queryInterface.addIndex('notifications', {
    fields: ['guest_session_id', 'dedup_key'],
    unique: true,
    name: 'uq_notifications_guest_dedup',
  });
}

export async function down({ context: queryInterface }) {
  await queryInterface.dropTable('notifications');
}
