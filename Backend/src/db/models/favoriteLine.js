import { DataTypes } from 'sequelize';

// Línea favorita de un pasajero (tabla puente, clave primaria compuesta).
export function defineFavoriteLine(sequelize) {
  return sequelize.define(
    'FavoriteLine',
    {
      userId: { type: DataTypes.INTEGER, primaryKey: true },
      lineId: { type: DataTypes.INTEGER, primaryKey: true },
    },
    { tableName: 'favorite_lines', underscored: true, createdAt: true, updatedAt: false },
  );
}

export function associateFavoriteLine(models) {
  models.FavoriteLine.belongsTo(models.User, { foreignKey: 'user_id' });
  models.FavoriteLine.belongsTo(models.Line, { foreignKey: 'line_id' });
}
