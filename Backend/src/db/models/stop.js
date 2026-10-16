import { DataTypes } from 'sequelize';

// Paradero (C38): punto geográfico con texto de búsqueda precomputado.
export function defineStop(sequelize) {
  return sequelize.define(
    'Stop',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      code: { type: DataTypes.STRING, allowNull: false, unique: true },
      name: { type: DataTypes.STRING, allowNull: false },
      latitude: { type: DataTypes.DOUBLE, allowNull: false },
      longitude: { type: DataTypes.DOUBLE, allowNull: false },
      isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      searchText: { type: DataTypes.STRING, allowNull: false },
    },
    { tableName: 'stops', underscored: true, timestamps: false },
  );
}

export function associateStop(models) {
  models.Stop.hasMany(models.RouteStop, { foreignKey: 'stop_id' });
  models.Stop.hasMany(models.TripStop, { foreignKey: 'stop_id' });
  models.Stop.hasMany(models.StopRequest, { foreignKey: 'stop_id' });
  models.Stop.belongsToMany(models.User, { through: models.FavoriteStop, foreignKey: 'stop_id' });
}
