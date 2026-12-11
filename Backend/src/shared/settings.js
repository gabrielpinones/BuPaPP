import { OperationSettings } from '../db/models/index.js';
import { AppError } from './errors.js';

export async function loadSettings(options = {}) {
  const settings = await OperationSettings.findOne(options);
  if (!settings) {
    throw new AppError(
      500,
      'SETTINGS_NOT_INITIALIZED',
      'La configuración de operación no está inicializada; ejecuta npm run seed',
    );
  }
  return settings;
}
