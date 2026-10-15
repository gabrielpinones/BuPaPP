import { DataTypes } from 'sequelize';

// Única tabla de la Fase 0: parámetros operativos editables por el admin.
// Sin updated_by (FK a users) hasta la Fase 1, y sin link_max_distance_m:
// el CEO rechazó la validación de cercanía del pasajero (C46).
export async function up({ context: queryInterface }) {
  await queryInterface.createTable('operation_settings', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    tolerance_minutes: { type: DataTypes.INTEGER, allowNull: false }, // C74
    stale_location_seconds: { type: DataTypes.INTEGER, allowNull: false }, // C04
    lost_location_seconds: { type: DataTypes.INTEGER, allowNull: false }, // C04, C85
    stop_pass_radius_m: { type: DataTypes.INTEGER, allowNull: false }, // C03, C51
    min_request_distance_m: { type: DataTypes.INTEGER, allowNull: false }, // C49
    updated_at: { type: DataTypes.DATE, allowNull: false },
  });
}

export async function down({ context: queryInterface }) {
  await queryInterface.dropTable('operation_settings');
}
