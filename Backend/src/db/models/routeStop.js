import { DataTypes } from 'sequelize';

// Paradero de un recorrido con su orden (2 a 50 por recorrido, C68): sin
// repetir paradero ni orden dentro del mismo recorrido (únicos compuestos).
export function defineRouteStop(sequelize) {
  return sequelize.define(
    'RouteStop',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      routeId: { type: DataTypes.INTEGER, allowNull: false },
      stopId: { type: DataTypes.INTEGER, allowNull: false },
      stopOrder: { type: DataTypes.INTEGER, allowNull: false },
    },
    { tableName: 'route_stops', underscored: true, timestamps: false },
  );
}

export function associateRouteStop(models) {
  models.RouteStop.belongsTo(models.Route, { foreignKey: 'route_id' });
  models.RouteStop.belongsTo(models.Stop, { foreignKey: 'stop_id' });
}
