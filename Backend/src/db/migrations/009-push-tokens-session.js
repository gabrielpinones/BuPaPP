import { DataTypes } from 'sequelize';

// push_tokens suma session_id (la sesión que registró el token, para borrarlo al
// cerrarla) e índices por dueño: cada aviso busca los tokens de un usuario o de un
// invitado y recorría la tabla entera. Sin FK: el id solo sirve para borrar.

export async function up({ context: queryInterface }) {
  await queryInterface.addColumn('push_tokens', 'session_id', {
    type: DataTypes.INTEGER,
    allowNull: true,
  });
  await queryInterface.addIndex('push_tokens', ['user_id'], { name: 'idx_push_tokens_user' });
  await queryInterface.addIndex('push_tokens', ['guest_session_id'], {
    name: 'idx_push_tokens_guest_session',
  });
  await queryInterface.addIndex('push_tokens', ['session_id'], { name: 'idx_push_tokens_session' });
}

export async function down({ context: queryInterface }) {
  await queryInterface.removeIndex('push_tokens', 'idx_push_tokens_session');
  await queryInterface.removeIndex('push_tokens', 'idx_push_tokens_guest_session');
  await queryInterface.removeIndex('push_tokens', 'idx_push_tokens_user');
  await queryInterface.removeColumn('push_tokens', 'session_id');
}
