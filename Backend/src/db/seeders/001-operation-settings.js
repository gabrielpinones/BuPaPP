// Fila única con los valores por defecto de la tabla «Parámetros» del
// documento de decisiones (columna operation_settings).
export const DEFAULT_OPERATION_SETTINGS = {
  tolerance_minutes: 5, // C74
  stale_location_seconds: 30, // C04
  lost_location_seconds: 120, // C04, C85
  stop_pass_radius_m: 40, // C03, C51
  min_request_distance_m: 150, // C49
};

export async function insertDefaultOperationSettings(queryInterface) {
  await queryInterface.bulkInsert('operation_settings', [
    { ...DEFAULT_OPERATION_SETTINGS, updated_at: new Date() },
  ]);
}

export async function up({ context: queryInterface }) {
  await insertDefaultOperationSettings(queryInterface);
}

export async function down({ context: queryInterface }) {
  await queryInterface.bulkDelete('operation_settings', null, {});
}
