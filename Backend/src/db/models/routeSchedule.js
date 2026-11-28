import { DataTypes } from 'sequelize';

// Horario de operación de un recorrido por día de semana (C36): un solo
// rango por (route_id, day_of_week), con day_of_week entre 0 y 6 (CHECK en
// la migración).
export function defineRouteSchedule(sequelize) {
  return sequelize.define(
    'RouteSchedule',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      routeId: { type: DataTypes.INTEGER, allowNull: false },
      dayOfWeek: { type: DataTypes.INTEGER, allowNull: false },
      startTime: { type: DataTypes.TIME, allowNull: false },
      endTime: { type: DataTypes.TIME, allowNull: false },
    },
    { tableName: 'route_schedules', underscored: true, timestamps: false },
  );
}

export function associateRouteSchedule(models) {
  models.RouteSchedule.belongsTo(models.Route, { foreignKey: 'route_id' });
}
