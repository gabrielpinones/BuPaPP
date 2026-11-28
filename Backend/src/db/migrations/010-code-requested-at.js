import { DataTypes } from 'sequelize';

// users suma code_requested_at: el reloj de la espera de 60 s entre correos o SMS de
// códigos y enlaces (reenvío de verificación, olvido de contraseña, recuperación por
// teléfono). Se reclama con una actualización condicional; comprobar la espera
// leyendo el último token dejaba pasar las solicitudes simultáneas.

export async function up({ context: queryInterface }) {
  await queryInterface.addColumn('users', 'code_requested_at', {
    type: DataTypes.DATE,
    allowNull: true,
  });
}

export async function down({ context: queryInterface }) {
  if (queryInterface.sequelize.getDialect() === 'sqlite') {
    // Sequelize quita una columna de SQLite recreando la tabla, y eso falla con
    // las filas de users que otras tablas referencian: se usa DROP COLUMN.
    await queryInterface.sequelize.query('ALTER TABLE users DROP COLUMN code_requested_at');
    return;
  }
  await queryInterface.removeColumn('users', 'code_requested_at');
}
