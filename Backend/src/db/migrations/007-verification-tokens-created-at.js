import { DataTypes } from 'sequelize';

// verification_tokens suma created_at: la regla de reenvío a los 60 s
// (C10, C12) necesita saber cuándo se creó el último código. No estaba en
// el diagrama 7; se agrega por requisito funcional, no por precaución.

export async function up({ context: queryInterface }) {
  await queryInterface.addColumn('verification_tokens', 'created_at', {
    type: DataTypes.DATE,
    allowNull: false,
    defaultValue: DataTypes.NOW,
  });
}

export async function down({ context: queryInterface }) {
  await queryInterface.removeColumn('verification_tokens', 'created_at');
}
