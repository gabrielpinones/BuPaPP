import { DataTypes } from 'sequelize';
import { STOP_SECTOR } from '../enums.js';

// Paradero (C38): punto geográfico con texto de búsqueda precomputado y la
// ficha del panel web (migración 013). Sin timestamps de Sequelize: created_at
// es una columna común con valor por defecto y no hay updated_at.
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
      sector: { type: DataTypes.ENUM(...STOP_SECTOR), allowNull: false, defaultValue: 'CENTRO' },
      description: { type: DataTypes.TEXT, allowNull: true },
      address: { type: DataTypes.STRING, allowNull: true },
      amenities: { type: DataTypes.JSON, allowNull: true }, // arreglo de textos
      accessibility: { type: DataTypes.STRING, allowNull: true },
      landmark: { type: DataTypes.STRING, allowNull: true },
      imageUrl: { type: DataTypes.STRING, allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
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
