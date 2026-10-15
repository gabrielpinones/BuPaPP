import { ConflictError } from './errors.js';

// Convención de conflictos: una acción que afecta registros existentes responde
// 409 con la lista de afectados y se confirma reenviándola con ?force=true.
export function isForceRequested(query = {}) {
  return query.force === 'true';
}

export function conflictWithAffected(message, affected) {
  return new ConflictError(message, { affected });
}
