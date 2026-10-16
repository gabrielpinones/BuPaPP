import { DataTypes } from 'sequelize';
import {
  INCIDENT_STATUS,
  INCIDENT_TYPE,
  PASS_STATUS,
  SEVERITY,
  SHIFT_STATUS,
  TRIP_CANCEL_REASON,
  TRIP_END_REASON,
  TRIP_STATUS,
  VEHICLE_STATUS,
} from '../enums.js';

// Bloque operación (diagrama 7): vehículos con su historial de estados
// (C58, C59), turnos, viajes con sus paraderos copiados (C03), desvíos
// (C78) e incidencias (C61, C73). Agrega updated_by a operation_settings,
// que quedó pendiente en la Fase 0 hasta que existiera users.

const RESTRICT = { onUpdate: 'CASCADE', onDelete: 'RESTRICT' };

export async function up({ context: queryInterface }) {
  await queryInterface.createTable('vehicles', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    identifier: { type: DataTypes.STRING, allowNull: false, unique: true }, // número interno
    license_plate: { type: DataTypes.STRING, allowNull: false, unique: true }, // normalizada
    link_code: { type: DataTypes.STRING, allowNull: false, unique: true }, // QR, regenerable (C45)
    capacity: { type: DataTypes.INTEGER, allowNull: false },
    status: {
      type: DataTypes.ENUM(...VEHICLE_STATUS),
      allowNull: false,
      defaultValue: 'OPERATIONAL',
    },
    is_enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  });

  await queryInterface.createTable('shifts', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    driver_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'drivers', key: 'user_id' },
      ...RESTRICT,
    },
    vehicle_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'vehicles', key: 'id' },
      ...RESTRICT,
    },
    created_by: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      ...RESTRICT,
    },
    scheduled_start: { type: DataTypes.DATE, allowNull: false },
    scheduled_end: { type: DataTypes.DATE, allowNull: false },
    actual_start: { type: DataTypes.DATE, allowNull: true },
    actual_end: { type: DataTypes.DATE, allowNull: true },
    status: {
      type: DataTypes.ENUM(...SHIFT_STATUS),
      allowNull: false,
      defaultValue: 'SCHEDULED',
    },
    start_delay_min: { type: DataTypes.INTEGER, allowNull: true }, // C62
    ended_early: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false }, // C64
    justification: { type: DataTypes.TEXT, allowNull: true }, // C62
  });

  await queryInterface.createTable('vehicle_status_changes', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    vehicle_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'vehicles', key: 'id' },
      ...RESTRICT,
    },
    changed_by: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      ...RESTRICT,
    },
    shift_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: 'shifts', key: 'id' },
      ...RESTRICT,
    },
    from_status: { type: DataTypes.ENUM(...VEHICLE_STATUS), allowNull: false },
    to_status: { type: DataTypes.ENUM(...VEHICLE_STATUS), allowNull: false },
    // La obligatoriedad y el mínimo de 10 caracteres (C58) se validan en la
    // API de la Fase 5 según quién cambia el estado; aquí queda opcional
    // para no forzar textos inventados en acciones del admin (C59).
    reason: { type: DataTypes.TEXT, allowNull: true },
    changed_at: { type: DataTypes.DATE, allowNull: false },
  });

  await queryInterface.createTable('trips', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    shift_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'shifts', key: 'id' },
      ...RESTRICT,
    },
    route_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'routes', key: 'id' },
      ...RESTRICT,
    },
    sequence: { type: DataTypes.INTEGER, allowNull: false }, // orden en el turno
    scheduled_start: { type: DataTypes.DATE, allowNull: false },
    actual_start: { type: DataTypes.DATE, allowNull: true },
    actual_end: { type: DataTypes.DATE, allowNull: true },
    status: { type: DataTypes.ENUM(...TRIP_STATUS), allowNull: false, defaultValue: 'SCHEDULED' },
    end_reason: { type: DataTypes.ENUM(...TRIP_END_REASON), allowNull: true }, // C55, C60
    cancel_reason: { type: DataTypes.ENUM(...TRIP_CANCEL_REASON), allowNull: true }, // C65
    reason_note: { type: DataTypes.TEXT, allowNull: true }, // C55, C65
    start_delay_min: { type: DataTypes.INTEGER, allowNull: true }, // C62
    arrived_terminal_at: { type: DataTypes.DATE, allowNull: true },
    route_geometry: { type: DataTypes.JSON, allowNull: true }, // copia al iniciar (C35)
    // Última posición conocida: solo se guarda la última (RNF, doc 7).
    last_latitude: { type: DataTypes.DOUBLE, allowNull: true },
    last_longitude: { type: DataTypes.DOUBLE, allowNull: true },
    last_location_at: { type: DataTypes.DATE, allowNull: true },
  });

  await queryInterface.addIndex('trips', {
    fields: ['shift_id', 'sequence'],
    unique: true,
    name: 'uq_trips_shift_sequence',
  });

  await queryInterface.createTable('trip_stops', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    trip_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'trips', key: 'id' },
      ...RESTRICT,
    },
    stop_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'stops', key: 'id' },
      ...RESTRICT,
    },
    stop_order: { type: DataTypes.INTEGER, allowNull: false },
    pass_status: {
      type: DataTypes.ENUM(...PASS_STATUS),
      allowNull: false,
      defaultValue: 'PENDING',
    }, // C03
    passed_at: { type: DataTypes.DATE, allowNull: true },
    reviewed_by: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      ...RESTRICT,
    },
    reviewed_at: { type: DataTypes.DATE, allowNull: true },
  });

  await queryInterface.addIndex('trip_stops', {
    fields: ['trip_id', 'stop_order'],
    unique: true,
    name: 'uq_trip_stops_trip_order',
  });

  await queryInterface.createTable('trip_deviations', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    trip_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'trips', key: 'id' },
      ...RESTRICT,
    },
    started_at: { type: DataTypes.DATE, allowNull: false },
    ended_at: { type: DataTypes.DATE, allowNull: true },
    max_distance_m: { type: DataTypes.INTEGER, allowNull: false },
  });

  await queryInterface.createTable('incidents', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    driver_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'drivers', key: 'user_id' },
      ...RESTRICT,
    },
    vehicle_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'vehicles', key: 'id' },
      ...RESTRICT,
    },
    trip_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: 'trips', key: 'id' },
      ...RESTRICT,
    },
    reviewed_by: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      ...RESTRICT,
    },
    type: { type: DataTypes.ENUM(...INCIDENT_TYPE), allowNull: false },
    severity: { type: DataTypes.ENUM(...SEVERITY), allowNull: false },
    description: { type: DataTypes.TEXT, allowNull: false },
    photo_url: { type: DataTypes.STRING, allowNull: true },
    status: {
      type: DataTypes.ENUM(...INCIDENT_STATUS),
      allowNull: false,
      defaultValue: 'OPEN',
    },
    admin_note: { type: DataTypes.TEXT, allowNull: true },
    reported_at: { type: DataTypes.DATE, allowNull: false },
    reviewed_at: { type: DataTypes.DATE, allowNull: true },
    resolved_at: { type: DataTypes.DATE, allowNull: true },
    // C61: el conductor avisa al admin; el admin escala a conductores (mismo
    // recorrido) y a pasajeros (C80), y la incidencia guarda cuándo.
    drivers_notified_at: { type: DataTypes.DATE, allowNull: true },
    passengers_notified_at: { type: DataTypes.DATE, allowNull: true },
  });

  // Pendiente desde la Fase 0: quién actualizó los parámetros operativos.
  await queryInterface.addColumn('operation_settings', 'updated_by', {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'users', key: 'id' },
    ...RESTRICT,
  });
}

export async function down({ context: queryInterface }) {
  await queryInterface.removeColumn('operation_settings', 'updated_by');
  await queryInterface.dropTable('incidents');
  await queryInterface.dropTable('trip_deviations');
  await queryInterface.dropTable('trip_stops');
  await queryInterface.dropTable('trips');
  await queryInterface.dropTable('vehicle_status_changes');
  await queryInterface.dropTable('shifts');
  await queryInterface.dropTable('vehicles');
}
