import { DataTypes, Op } from 'sequelize';
import { DIRECTION, GEOMETRY_STATUS, LINE_STATUS } from '../enums.js';

// Bloque red (diagrama 7): líneas, recorridos de ida y vuelta (C68, sin
// circulares), horarios por día, paraderos y las tablas de favoritos
// (pertenecen a cuentas, pero se crean aquí porque referencian lines y
// stops).

const RESTRICT = { onUpdate: 'CASCADE', onDelete: 'RESTRICT' };

export async function up({ context: queryInterface }) {
  await queryInterface.createTable('lines', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    code: { type: DataTypes.STRING, allowNull: false, unique: true },
    name: { type: DataTypes.STRING, allowNull: false },
    color: { type: DataTypes.STRING, allowNull: false },
    status: { type: DataTypes.ENUM(...LINE_STATUS), allowNull: false, defaultValue: 'ACTIVE' },
    status_reason: { type: DataTypes.STRING, allowNull: true }, // C37
    expected_resume_at: { type: DataTypes.DATE, allowNull: true }, // C37
    search_text: { type: DataTypes.STRING, allowNull: false }, // C38
    created_at: { type: DataTypes.DATE, allowNull: false },
    updated_at: { type: DataTypes.DATE, allowNull: false },
  });

  await queryInterface.createTable('routes', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    line_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'lines', key: 'id' },
      ...RESTRICT,
    },
    direction: { type: DataTypes.ENUM(...DIRECTION), allowNull: false },
    geometry: { type: DataTypes.JSON, allowNull: true }, // C35, null hasta calcular
    distance_m: { type: DataTypes.INTEGER, allowNull: true },
    estimated_duration_s: { type: DataTypes.INTEGER, allowNull: true },
    geometry_status: {
      type: DataTypes.ENUM(...GEOMETRY_STATUS),
      allowNull: false,
      defaultValue: 'PENDING',
    },
    is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  });

  // C68: cada lí tiene como máximo ida y vuelta, sin recorridos circulares.
  await queryInterface.addIndex('routes', {
    fields: ['line_id', 'direction'],
    unique: true,
    name: 'uq_routes_line_direction',
  });

  await queryInterface.createTable('route_schedules', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    route_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'routes', key: 'id' },
      ...RESTRICT,
    },
    day_of_week: { type: DataTypes.INTEGER, allowNull: false }, // C36: 0 (dom) a 6 (sáb)
    start_time: { type: DataTypes.TIME, allowNull: false },
    end_time: { type: DataTypes.TIME, allowNull: false },
  });

  // OJO: primero el CHECK y luego los índices. SQLite agrega un CHECK
  // reconstruyendo la tabla, lo que destruye los índices creados antes.
  await queryInterface.addConstraint('route_schedules', {
    fields: ['day_of_week'],
    type: 'check',
    name: 'chk_route_schedules_day_of_week',
    where: { day_of_week: { [Op.between]: [0, 6] } },
  });

  await queryInterface.addIndex('route_schedules', {
    fields: ['route_id', 'day_of_week'],
    unique: true,
    name: 'uq_route_schedules_route_day',
  });

  await queryInterface.createTable('stops', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    code: { type: DataTypes.STRING, allowNull: false, unique: true },
    name: { type: DataTypes.STRING, allowNull: false },
    latitude: { type: DataTypes.DOUBLE, allowNull: false },
    longitude: { type: DataTypes.DOUBLE, allowNull: false },
    is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    search_text: { type: DataTypes.STRING, allowNull: false }, // C38
  });

  await queryInterface.createTable('route_stops', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    route_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'routes', key: 'id' },
      ...RESTRICT,
    },
    stop_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'stops', key: 'id' },
      ...RESTRICT,
    },
    stop_order: { type: DataTypes.INTEGER, allowNull: false },
  });

  await queryInterface.addIndex('route_stops', {
    fields: ['route_id', 'stop_order'],
    unique: true,
    name: 'uq_route_stops_route_order',
  });
  await queryInterface.addIndex('route_stops', {
    fields: ['route_id', 'stop_id'],
    unique: true,
    name: 'uq_route_stops_route_stop',
  });

  await queryInterface.createTable('favorite_lines', {
    user_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      references: { model: 'users', key: 'id' },
      ...RESTRICT,
    },
    line_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      references: { model: 'lines', key: 'id' },
      ...RESTRICT,
    },
    created_at: { type: DataTypes.DATE, allowNull: false },
  });

  await queryInterface.createTable('favorite_stops', {
    user_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      references: { model: 'users', key: 'id' },
      ...RESTRICT,
    },
    stop_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      references: { model: 'stops', key: 'id' },
      ...RESTRICT,
    },
    created_at: { type: DataTypes.DATE, allowNull: false },
  });
}

export async function down({ context: queryInterface }) {
  await queryInterface.dropTable('favorite_stops');
  await queryInterface.dropTable('favorite_lines');
  await queryInterface.dropTable('route_stops');
  await queryInterface.dropTable('stops');
  await queryInterface.dropTable('route_schedules');
  await queryInterface.dropTable('routes');
  await queryInterface.dropTable('lines');
}
