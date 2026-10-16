import { DataTypes } from 'sequelize';

// Perfil conductor (C72): extensión 1:1 de users; así shifts.driver_id solo
// acepta usuarios con role DRIVER.
export function defineDriver(sequelize) {
  return sequelize.define(
    'Driver',
    {
      userId: { type: DataTypes.INTEGER, primaryKey: true },
      rut: { type: DataTypes.STRING, allowNull: false, unique: true }, // C72
    },
    { tableName: 'drivers', underscored: true, timestamps: false },
  );
}

export function associateDriver(models) {
  models.Driver.belongsTo(models.User, { foreignKey: 'user_id' });
  models.Driver.hasMany(models.Shift, { foreignKey: 'driver_id' });
  models.Driver.hasMany(models.Incident, { foreignKey: 'driver_id' });
}
