import { DataTypes } from 'sequelize';
import { LINE_STATUS } from '../enums.js';

// Línea de transporte (C37, C38): suspensión con motivo y fecha estimada de
// reanudación, y texto de búsqueda precomputado.
export function defineLine(sequelize) {
  return sequelize.define(
    'Line',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      code: { type: DataTypes.STRING, allowNull: false, unique: true },
      name: { type: DataTypes.STRING, allowNull: false },
      color: { type: DataTypes.STRING, allowNull: false },
      status: {
        type: DataTypes.ENUM(...LINE_STATUS),
        allowNull: false,
        defaultValue: 'ACTIVE',
      },
      statusReason: { type: DataTypes.STRING, allowNull: true },
      expectedResumeAt: { type: DataTypes.DATE, allowNull: true },
      searchText: { type: DataTypes.STRING, allowNull: false },
    },
    { tableName: 'lines', underscored: true },
  );
}

export function associateLine(models) {
  models.Line.hasMany(models.Route, { foreignKey: 'line_id' });
  models.Line.belongsToMany(models.User, { through: models.FavoriteLine, foreignKey: 'line_id' });
}
