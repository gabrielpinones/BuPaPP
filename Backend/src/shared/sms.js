import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from './errors.js';

// SMS simulado (convenciones del documento de decisiones): solo para desarrollo
// y pruebas. El proveedor escribe el código en el log del servidor y nunca en
// la respuesta HTTP. No hay proveedor real, y en producción un código en el log
// es un código filtrado: allí el envío responde 503 en vez de simularse.

// Los flujos que mandan SMS la llaman antes de crear nada, para que un servidor
// sin proveedor no deje cuentas o códigos a medias ni revele si una cuenta existe.
export function assertSmsAvailable() {
  if (env.NODE_ENV === 'production') {
    throw new AppError(
      503,
      'SMS_NOT_CONFIGURED',
      'El envío de SMS no está disponible en este servidor',
    );
  }
}

export async function sendSmsCode({ to, code, purpose }) {
  assertSmsAvailable();
  const texto =
    purpose === 'PASSWORD_RESET' ? 'recuperación de tu contraseña' : 'verificación de tu cuenta';
  logger.info(`[SMS simulado] a ${to}: código de ${texto} ${code}`);
  return true;
}
