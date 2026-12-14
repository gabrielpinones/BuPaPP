import { DataTypes } from 'sequelize';

// users suma email_change_requested_at: PUT /me/email envía un código a una
// dirección ajena y necesita un reloj por cuenta que se pueda reclamar con una
// actualización condicional (la espera de 60 s, C10), porque comprobarla leyendo
// el último token dejaba pasar a las solicitudes simultáneas.

export async function up({ context: queryInterface }) {
  await queryInterface.addColumn('users', 'email_change_requested_at', {
    type: DataTypes.DATE,
    allowNull: true,
  });
}

export async function down({ context: queryInterface }) {
  if (queryInterface.sequelize.getDialect() === 'sqlite') {
    // Sequelize quita una columna de SQLite recreando la tabla, y eso falla con
    // las filas de users que otras tablas referencian: se usa DROP COLUMN.
    await queryInterface.sequelize.query('ALTER TABLE users DROP COLUMN email_change_requested_at');
    return;
  }
  await queryInterface.removeColumn('users', 'email_change_requested_at');
}
