import { DataTypes } from 'sequelize';

// password_version en users y sessions: cada cambio de contraseña (cambio, enlace
// de correo, recuperación por teléfono) sube la versión del usuario, y la sesión
// guarda la versión con la que se autenticó. Un ingreso que ya había comprobado la
// contraseña antes del cambio crea su sesión con la versión vieja y queda rechazado.

export async function up({ context: queryInterface }) {
  for (const table of ['users', 'sessions']) {
    await queryInterface.addColumn(table, 'password_version', {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    });
  }
}

export async function down({ context: queryInterface }) {
  for (const table of ['sessions', 'users']) {
    if (queryInterface.sequelize.getDialect() === 'sqlite') {
      // Ver 010: recrear users falla con las filas que otras tablas referencian.
      await queryInterface.sequelize.query(`ALTER TABLE ${table} DROP COLUMN password_version`);
    } else {
      await queryInterface.removeColumn(table, 'password_version');
    }
  }
}
