import { DataTypes, Op } from 'sequelize';
import { LINK_END_REASON, LINK_METHOD, REQUEST_STATUS, CLOSE_REASON } from '../enums.js';

// Bloque viaje y solicitud (diagrama 7): vinculación del pasajero con un
// viaje en curso (C45, C46, C47) y solicitudes de parada con sus estados
// (C48, C50, C52).

const RESTRICT = { onUpdate: 'CASCADE', onDelete: 'RESTRICT' };

export async function up({ context: queryInterface }) {
  await queryInterface.createTable('linkages', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    trip_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'trips', key: 'id' },
      ...RESTRICT,
    },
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
    method: { type: DataTypes.ENUM(...LINK_METHOD), allowNull: false },
    linked_at: { type: DataTypes.DATE, allowNull: false },
    unlinked_at: { type: DataTypes.DATE, allowNull: true },
    end_reason: { type: DataTypes.ENUM(...LINK_END_REASON), allowNull: true },
  });

  // C46/C47: la vinculación es de un pasajero (cuenta o invitado), nunca de
  // ambos ni de ninguno.
  await queryInterface.addConstraint('linkages', {
    fields: ['user_id', 'guest_session_id'],
    type: 'check',
    name: 'chk_linkages_exactly_one_owner',
    where: {
      [Op.or]: [
        { [Op.and]: [{ user_id: { [Op.ne]: null } }, { guest_session_id: null }] },
        { [Op.and]: [{ user_id: null }, { guest_session_id: { [Op.ne]: null } }] },
      ],
    },
  });

  // VIA-01/C47: una sola vinculación activa por pasajero o invitado.
  await queryInterface.addIndex('linkages', {
    fields: ['user_id'],
    unique: true,
    name: 'uq_linkages_active_user',
    where: { unlinked_at: null },
  });
  await queryInterface.addIndex('linkages', {
    fields: ['guest_session_id'],
    unique: true,
    name: 'uq_linkages_active_guest',
    where: { unlinked_at: null },
  });

  await queryInterface.createTable('stop_requests', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    linkage_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'linkages', key: 'id' },
      ...RESTRICT,
    },
    stop_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'stops', key: 'id' },
      ...RESTRICT,
    },
    status: { type: DataTypes.ENUM(...REQUEST_STATUS), allowNull: false, defaultValue: 'SENT' },
    close_reason: { type: DataTypes.ENUM(...CLOSE_REASON), allowNull: true }, // C52
    idempotency_key: { type: DataTypes.STRING, allowNull: true, unique: true }, // C50
    requested_at: { type: DataTypes.DATE, allowNull: false },
    closed_at: { type: DataTypes.DATE, allowNull: true },
  });

  // VIA-02/C48: una sola solicitud abierta por vinculación.
  await queryInterface.addIndex('stop_requests', {
    fields: ['linkage_id'],
    unique: true,
    name: 'uq_stop_requests_open_per_linkage',
    where: { status: { [Op.ne]: 'CLOSED' } },
  });
}

export async function down({ context: queryInterface }) {
  await queryInterface.dropTable('stop_requests');
  await queryInterface.dropTable('linkages');
}
