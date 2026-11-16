import { DataTypes } from 'sequelize';
import { ALIAS } from '../../config/constants.js';
import { ACCOUNT_STATUS, AUTH_PROVIDER, ROLE } from '../enums.js';

// Usuario con role (diagrama 7): pasajero, conductor y administrador viven
// en la misma tabla; lo propio del conductor está en drivers.
export function defineUser(sequelize) {
  return sequelize.define(
    'User',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      role: { type: DataTypes.ENUM(...ROLE), allowNull: false },
      name: { type: DataTypes.STRING, allowNull: false },
      alias: { type: DataTypes.STRING(15), allowNull: true, validate: { is: ALIAS.RE } }, // C23
      aliasNormalized: { type: DataTypes.STRING, allowNull: true, unique: true }, // C23
      email: { type: DataTypes.STRING, allowNull: true, unique: true },
      phone: { type: DataTypes.STRING, allowNull: true, unique: true },
      passwordHash: { type: DataTypes.STRING, allowNull: true }, // null con Google (C11)
      authProvider: { type: DataTypes.ENUM(...AUTH_PROVIDER), allowNull: false },
      providerUserId: { type: DataTypes.STRING, allowNull: true },
      photoUrl: { type: DataTypes.STRING, allowNull: true },
      status: {
        type: DataTypes.ENUM(...ACCOUNT_STATUS),
        allowNull: false,
        defaultValue: 'ACTIVE',
      },
      verifiedAt: { type: DataTypes.DATE, allowNull: true }, // null = sin verificar
      twoFactorEnabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      twoFactorSecret: { type: DataTypes.STRING, allowNull: true }, // cifrado (C22)
      failedLoginAttempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      lockedUntil: { type: DataTypes.DATE, allowNull: true },
      termsAcceptedAt: { type: DataTypes.DATE, allowNull: false },
      emailChangeRequestedAt: { type: DataTypes.DATE, allowNull: true }, // espera de PUT /me/email
      codeRequestedAt: { type: DataTypes.DATE, allowNull: true }, // espera entre códigos y enlaces
      passwordVersion: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    },
    { tableName: 'users', underscored: true },
  );
}

export function associateUser(models) {
  models.User.hasOne(models.Preference, { foreignKey: 'user_id' });
  models.User.hasMany(models.Session, { foreignKey: 'user_id' });
  models.User.hasMany(models.VerificationToken, { foreignKey: 'user_id' });
  models.User.hasMany(models.PushToken, { foreignKey: 'user_id' });
  models.User.hasOne(models.Driver, { foreignKey: 'user_id' });
  models.User.belongsToMany(models.Line, { through: models.FavoriteLine, foreignKey: 'user_id' });
  models.User.belongsToMany(models.Stop, { through: models.FavoriteStop, foreignKey: 'user_id' });
  models.User.hasMany(models.Shift, { foreignKey: 'created_by', as: 'createdShifts' });
  models.User.hasMany(models.VehicleStatusChange, {
    foreignKey: 'changed_by',
    as: 'statusChanges',
  });
  models.User.hasMany(models.TripStop, { foreignKey: 'reviewed_by', as: 'reviewedTripStops' });
  models.User.hasMany(models.Incident, { foreignKey: 'reviewed_by', as: 'reviewedIncidents' });
  models.User.hasMany(models.Linkage, { foreignKey: 'user_id' });
  models.User.hasMany(models.Notification, { foreignKey: 'user_id' });
  models.User.hasMany(models.OperationSettings, {
    foreignKey: 'updated_by',
    as: 'settingsUpdates',
  });
}
