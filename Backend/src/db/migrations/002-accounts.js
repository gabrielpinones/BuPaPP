import { DataTypes, Op } from 'sequelize';
import {
  ACCOUNT_STATUS,
  AUTH_PROVIDER,
  CHANNEL,
  PLATFORM,
  ROLE,
  THEME,
  TOKEN_TYPE,
} from '../enums.js';

// Bloque cuentas (diagrama 7): users con role, más las tablas propias de
// acceso y cuentas. Las tablas de favoritos van en la migración de red
// porque referencian lines y stops.

const RESTRICT = { onUpdate: 'CASCADE', onDelete: 'RESTRICT' };

export async function up({ context: queryInterface }) {
  await queryInterface.createTable('users', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    role: { type: DataTypes.ENUM(...ROLE), allowNull: false },
    name: { type: DataTypes.STRING, allowNull: false },
    alias: { type: DataTypes.STRING(15), allowNull: true }, // C23: 1 a 15
    alias_normalized: { type: DataTypes.STRING, allowNull: true, unique: true }, // C23
    email: { type: DataTypes.STRING, allowNull: true, unique: true },
    phone: { type: DataTypes.STRING, allowNull: true, unique: true },
    password_hash: { type: DataTypes.STRING, allowNull: true }, // null con Google (C11)
    auth_provider: { type: DataTypes.ENUM(...AUTH_PROVIDER), allowNull: false },
    provider_user_id: { type: DataTypes.STRING, allowNull: true },
    photo_url: { type: DataTypes.STRING, allowNull: true },
    status: { type: DataTypes.ENUM(...ACCOUNT_STATUS), allowNull: false, defaultValue: 'ACTIVE' },
    verified_at: { type: DataTypes.DATE, allowNull: true }, // null = sin verificar
    two_factor_enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    two_factor_secret: { type: DataTypes.STRING, allowNull: true }, // cifrado (C22)
    failed_login_attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    locked_until: { type: DataTypes.DATE, allowNull: true },
    terms_accepted_at: { type: DataTypes.DATE, allowNull: false },
    created_at: { type: DataTypes.DATE, allowNull: false },
    updated_at: { type: DataTypes.DATE, allowNull: false },
  });

  await queryInterface.createTable('guest_sessions', {
    id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 }, // C06
    created_at: { type: DataTypes.DATE, allowNull: false },
    last_seen_at: { type: DataTypes.DATE, allowNull: false },
    expires_at: { type: DataTypes.DATE, allowNull: false },
  });

  await queryInterface.createTable('sessions', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      ...RESTRICT,
    },
    jti: { type: DataTypes.STRING, allowNull: false, unique: true }, // C15, C16
    expires_at: { type: DataTypes.DATE, allowNull: false },
    revoked_at: { type: DataTypes.DATE, allowNull: true },
  });

  await queryInterface.createTable('preferences', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      unique: true,
      references: { model: 'users', key: 'id' },
      ...RESTRICT,
    },
    language: { type: DataTypes.STRING, allowNull: false, defaultValue: 'es' }, // C28
    theme: { type: DataTypes.ENUM(...THEME), allowNull: false, defaultValue: 'AUTO' },
    notifications_by_type: { type: DataTypes.JSON, allowNull: false }, // C27, C29
    updated_at: { type: DataTypes.DATE, allowNull: false },
  });

  await queryInterface.createTable('verification_tokens', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      ...RESTRICT,
    },
    type: { type: DataTypes.ENUM(...TOKEN_TYPE), allowNull: false }, // C07, C12, C20
    channel: { type: DataTypes.ENUM(...CHANNEL), allowNull: false },
    token_hash: { type: DataTypes.STRING, allowNull: false }, // el código SMS nunca sale en claro
    pending_value: { type: DataTypes.STRING, allowNull: true }, // p. ej. nuevo correo
    attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    expires_at: { type: DataTypes.DATE, allowNull: false },
    used_at: { type: DataTypes.DATE, allowNull: true },
  });

  await queryInterface.createTable('push_tokens', {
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
    token: { type: DataTypes.STRING, allowNull: false, unique: true }, // C02
    platform: { type: DataTypes.ENUM(...PLATFORM), allowNull: false },
    last_seen_at: { type: DataTypes.DATE, allowNull: false },
  });

  // C02: un token de push pertenece a un usuario o a una sesión de invitado.
  await queryInterface.addConstraint('push_tokens', {
    fields: ['user_id', 'guest_session_id'],
    type: 'check',
    name: 'chk_push_tokens_exactly_one_owner',
    where: {
      [Op.or]: [
        { [Op.and]: [{ user_id: { [Op.ne]: null } }, { guest_session_id: null }] },
        { [Op.and]: [{ user_id: null }, { guest_session_id: { [Op.ne]: null } }] },
      ],
    },
  });

  await queryInterface.createTable('drivers', {
    user_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      references: { model: 'users', key: 'id' },
      ...RESTRICT,
    },
    rut: { type: DataTypes.STRING, allowNull: false, unique: true }, // C72
  });
}

export async function down({ context: queryInterface }) {
  await queryInterface.dropTable('drivers');
  await queryInterface.dropTable('push_tokens');
  await queryInterface.dropTable('verification_tokens');
  await queryInterface.dropTable('preferences');
  await queryInterface.dropTable('sessions');
  await queryInterface.dropTable('guest_sessions');
  await queryInterface.dropTable('users');
}
