import { DataTypes } from 'sequelize';

// Paradero favorito de un pasajero (tabla puente, clave primaria compuesta).
export function defineFavoriteStop(sequelize) {
  return sequelize.define(
    'FavoriteStop',
    {
      userId: { type: DataTypes.INTEGER, primaryKey: true },
      stopId: { type: DataTypes.INTEGER, primaryKey: true },
    },
    { tableName: 'favorite_stops', underscored: true, createdAt: true, updatedAt: false },
  );
}

export function associateFavoriteStop(models) {
  models.FavoriteStop.belongsTo(models.User, { foreignKey: 'user_id' });
  models.FavoriteStop.belongsTo(models.Stop, { foreignKey: 'stop_id' });
}
