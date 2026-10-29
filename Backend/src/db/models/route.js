import { DataTypes } from 'sequelize';
import { DIRECTION, GEOMETRY_STATUS } from '../enums.js';

// Recorrido de una línea (C35, C68): ida o vuelta (máximo uno por sentido,
// sin circulares), con la geometría y sus métricas calculadas por
// OpenRouteService en la Fase 3. Los horarios viven en RouteSchedule.
export function defineRoute(sequelize) {
  return sequelize.define(
    'Route',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      lineId: { type: DataTypes.INTEGER, allowNull: false },
      direction: { type: DataTypes.ENUM(...DIRECTION), allowNull: false },
      geometry: { type: DataTypes.JSON, allowNull: true },
      distanceM: { type: DataTypes.INTEGER, allowNull: true },
      estimatedDurationS: { type: DataTypes.INTEGER, allowNull: true },
      geometryStatus: {
        type: DataTypes.ENUM(...GEOMETRY_STATUS),
        allowNull: false,
        defaultValue: 'PENDING',
      },
      isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    {
      tableName: 'routes',
      underscored: true,
      timestamps: false,
      // La geometría pesa miles de puntos y casi ninguna lectura la serializa:
      // por omisión no se trae. Quien la necesita pide Route.scope('withGeometry').
      defaultScope: { attributes: { exclude: ['geometry'] } },
      scopes: { withGeometry: {} },
    },
  );
}

export function associateRoute(models) {
  models.Route.belongsTo(models.Line, { foreignKey: 'line_id' });
  models.Route.hasMany(models.RouteSchedule, { foreignKey: 'route_id' });
  models.Route.hasMany(models.RouteStop, { foreignKey: 'route_id' });
  models.Route.hasMany(models.Trip, { foreignKey: 'route_id' });
}
