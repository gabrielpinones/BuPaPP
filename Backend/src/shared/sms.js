import { logger } from '../config/logger.js';

// SMS simulado (convenciones del documento de decisiones): el proveedor
// escribe el código en el log del servidor y nunca en la respuesta HTTP.

export async function sendSmsCode({ to, code, purpose }) {
  const texto =
    purpose === 'PASSWORD_RESET' ? 'recuperación de tu contraseña' : 'verificación de tu cuenta';
  logger.info(`[SMS simulado] a ${to}: código de ${texto} ${code}`);
  return true;
}
