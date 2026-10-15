import { sequelize } from '../connection.js';
import { defineOperationSettings } from './operationSettings.js';

// Registro central de modelos. Las fases siguientes agregan aquí los suyos
// (bloques: cuentas, red, operación, viaje y solicitud, avisos).
export const OperationSettings = defineOperationSettings(sequelize);

export { sequelize };
