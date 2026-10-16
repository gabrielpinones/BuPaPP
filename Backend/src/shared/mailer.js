import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

// Correo en desarrollo con nodemailer contra Mailpit (docker compose up).
// Si el envío falla se registra y la API sigue (los mensajes de la API son
// genéricos); sin Mailpit los correos no se ven, pero el flujo no se cae.

let transport;
function getTransport() {
  if (!transport) {
    transport = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: false,
      // Mailpit no exige autenticación; en producción se configura el relay.
    });
  }
  return transport;
}

export async function sendMail({ to, subject, text, html }) {
  try {
    await getTransport().sendMail({ from: env.MAIL_FROM, to, subject, text, html });
    logger.info(`Correo enviado a ${to}: ${subject}`);
    return true;
  } catch (err) {
    logger.error(`No se pudo enviar el correo a ${to}: ${err.message}`);
    return false;
  }
}

const BRAND = 'VoyBus';

export async function sendVerificationCodeEmail({ to, code, purpose }) {
  const esPropósito = purpose === 'EMAIL_CHANGE' ? 'cambio de correo' : 'verificación de tu cuenta';
  return sendMail({
    to,
    subject: `${BRAND} · Código de ${esPropósito}`,
    text: `Tu código de ${esPropósito} es ${code}. Vence en 15 minutos.`,
    html: `<p>Tu código de ${esPropósito} es <strong>${code}</strong>.</p><p>Vence en 15 minutos.</p>`,
  });
}

export async function sendPasswordResetEmail({ to, url }) {
  return sendMail({
    to,
    subject: `${BRAND} · Recuperación de contraseña`,
    text: `Abre este enlace para fijar tu nueva contraseña (vence en 30 minutos y solo se puede usar una vez): ${url}`,
    html: `<p>Abre este enlace para fijar tu nueva contraseña:</p><p><a href="${url}">${url}</a></p><p>Vence en 30 minutos y solo se puede usar una vez.</p>`,
  });
}

export async function sendDriverActivationEmail({ to, url }) {
  return sendMail({
    to,
    subject: `${BRAND} · Activa tu cuenta de conductor`,
    text: `Un administrador te creó una cuenta de conductor. Abre este enlace para crear tu contraseña (vence en 72 horas y solo se puede usar una vez): ${url}`,
    html: `<p>Un administrador te creó una cuenta de conductor.</p><p>Abre este enlace para crear tu contraseña:</p><p><a href="${url}">${url}</a></p><p>Vence en 72 horas y solo se puede usar una vez.</p>`,
  });
}
