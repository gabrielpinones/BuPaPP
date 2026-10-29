import bcrypt from 'bcrypt';
import sharp from 'sharp';
import {
  EMAIL_CHANGE_MAX_PER_ADDRESS_PER_DAY,
  PROFILE_PHOTO,
  VERIFICATION_CODE,
} from '../../config/constants.js';
import { Line, Preference, Stop, User, VerificationToken } from '../../db/models/index.js';
import {
  AppError,
  ConflictError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../../shared/errors.js';
import { sendVerificationCodeEmail } from '../../shared/mailer.js';
import { removePhoto, writePhoto } from '../../shared/uploads.js';
import { configurableTypes, LOCKED_TYPES } from '../ntf/preferences.js';
import { toPublicUser } from './serializers.js';
import { randomInt } from 'node:crypto';
import { Op } from 'sequelize';
import {
  assertCodeValid,
  assertNotLocked,
  clearFailedAttempts,
  failAttempt,
  invalidateResetLinks,
  reserveAttempt,
  sha256,
} from './auth.service.js';

// Perfil, foto, correo y preferencias (ACC-05, ACC-06, C22, C23, C24).

export function profileOf(user) {
  return toPublicUser(user);
}

export async function updateProfile(user, { name, alias }) {
  if (name !== undefined) user.name = name;
  if (alias !== undefined) {
    if (alias === null) {
      user.alias = null;
      user.aliasNormalized = null;
    } else {
      const normalized = alias.toUpperCase();
      const taken = await User.findOne({ where: { aliasNormalized: normalized } });
      if (taken && taken.id !== user.id) {
        throw new ConflictError('Ese alias ya está en uso', { alias: normalized });
      }
      user.alias = alias;
      user.aliasNormalized = normalized;
    }
  }
  await user.save();
  return profileOf(user);
}

// ---------- foto de perfil (C22) ----------

export async function saveProfilePhoto(user, buffer) {
  let image;
  try {
    image = sharp(buffer).rotate(); // respeta la orientación EXIF
    const metadata = await image.metadata();
    if (!['jpeg', 'png'].includes(metadata.format)) {
      throw new ValidationError('La foto debe ser JPG o PNG');
    }
  } catch (err) {
    if (err instanceof ValidationError) throw err;
    throw new ValidationError('El archivo no es una imagen válida');
  }
  // Reescalada a 512 × 512 y sin metadatos (sharp los elimina por defecto). Cada
  // foto tiene un nombre aleatorio nuevo; la anterior se borra una vez guardada la nueva.
  const previousUrl = user.photoUrl;
  const photoUrl = await writePhoto(
    'profiles',
    user.id,
    image
      .resize(PROFILE_PHOTO.SIZE_PX, PROFILE_PHOTO.SIZE_PX, { fit: 'cover' })
      .jpeg({ quality: 85 }),
  );
  try {
    user.photoUrl = photoUrl;
    await user.save();
  } catch (err) {
    await removePhoto(photoUrl);
    throw err;
  }
  await removePhoto(previousUrl);
  return profileOf(user);
}

export async function removeProfilePhoto(user) {
  if (user.photoUrl) {
    const previousUrl = user.photoUrl;
    user.photoUrl = null;
    await user.save();
    await removePhoto(previousUrl);
  }
  return profileOf(user);
}

// ---------- cambio de correo (C24) ----------

export async function requestEmailChange(user, { newEmail, password }) {
  // La contraseña actual cuenta en el mismo contador y bloqueo que el ingreso (C14, C18).
  assertNotLocked(user);
  const attempt = await reserveAttempt(user.id);
  if (!user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
    await failAttempt(user.id, attempt);
    throw new UnauthorizedError('La contraseña no es correcta');
  }
  await clearFailedAttempts(user.id);

  const normalized = newEmail.trim().toLowerCase();
  if (normalized === user.email) {
    throw new ValidationError('El correo nuevo es igual al actual');
  }
  const taken = await User.findOne({ where: { email: normalized } });
  if (taken && taken.id !== user.id) {
    throw new ConflictError('Ya existe una cuenta con ese correo');
  }

  // El código sale a una dirección que aún no es de la cuenta: tope por dirección
  // en 24 h (suma todas las cuentas) y una espera por cuenta, reclamada con una
  // actualización condicional para que las solicitudes simultáneas no la esquiven.
  const sentToday = await VerificationToken.count({
    where: {
      type: 'EMAIL_CHANGE',
      pendingValue: normalized,
      createdAt: { [Op.gt]: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    },
  });
  if (sentToday >= EMAIL_CHANGE_MAX_PER_ADDRESS_PER_DAY) {
    throw new AppError(
      429,
      'RATE_LIMITED',
      'Ya se enviaron demasiados códigos a ese correo; inténtalo mañana',
    );
  }
  const resendAfter = new Date(Date.now() - VERIFICATION_CODE.RESEND_SECONDS * 1000);
  const [claimed] = await User.update(
    { emailChangeRequestedAt: new Date() },
    {
      where: {
        id: user.id,
        [Op.or]: [
          { emailChangeRequestedAt: null },
          { emailChangeRequestedAt: { [Op.lte]: resendAfter } },
        ],
      },
    },
  );
  if (claimed === 0) {
    throw new AppError(
      429,
      'RESEND_TOO_SOON',
      `Espera ${VERIFICATION_CODE.RESEND_SECONDS} s antes de pedir otro código`,
    );
  }

  await VerificationToken.update(
    { usedAt: new Date() },
    { where: { userId: user.id, type: 'EMAIL_CHANGE', usedAt: null } },
  );
  const code = String(randomInt(0, 10 ** VERIFICATION_CODE.LENGTH)).padStart(
    VERIFICATION_CODE.LENGTH,
    '0',
  );
  await VerificationToken.create({
    userId: user.id,
    type: 'EMAIL_CHANGE',
    channel: 'EMAIL',
    tokenHash: sha256(code),
    pendingValue: normalized,
    expiresAt: new Date(Date.now() + VERIFICATION_CODE.TTL_MINUTES * 60 * 1000),
  });
  await sendVerificationCodeEmail({ to: normalized, code, purpose: 'EMAIL_CHANGE' });
  return { sent: true };
}

export async function confirmEmailChange(user, { code }) {
  const record = await VerificationToken.findOne({
    where: { userId: user.id, type: 'EMAIL_CHANGE', usedAt: null },
    order: [['id', 'DESC']],
  });
  // Mismo control que la verificación de la cuenta: vigencia, tope de intentos y un solo uso.
  await assertCodeValid(record, code, { maxAttempts: VERIFICATION_CODE.MAX_ATTEMPTS });
  user.email = record.pendingValue; // el nuevo correo ya quedó verificado
  await user.save();
  await invalidateResetLinks(user.id); // un enlace de recuperación viejo no vale con el correo nuevo
  return profileOf(user);
}

// ---------- preferencias (ACC-06, C27, C29) ----------

export async function getPreferences(user) {
  const preference = await Preference.findOne({ where: { userId: user.id } });
  if (!preference) throw new NotFoundError('No se encontraron las preferencias');
  return {
    language: preference.language,
    theme: preference.theme,
    notificationsByType: preference.notificationsByType,
    // C29: tipos que este rol puede activar o desactivar y los que no.
    configurableTypes: configurableTypes(user.role),
    lockedTypes: LOCKED_TYPES,
    updatedAt: preference.updatedAt,
  };
}

// C29: solo se aceptan tipos de aviso que el rol puede configurar; las
// alertas de parada y los avisos de GPS y del vehículo no se desactivan.
function assertConfigurableTypes(user, notificationsByType) {
  const allowed = configurableTypes(user.role);
  const details = Object.keys(notificationsByType)
    .filter((type) => !allowed.includes(type))
    .map((type) => ({
      path: `notificationsByType.${type}`,
      message: LOCKED_TYPES.includes(type)
        ? 'Este aviso no se puede desactivar'
        : 'Tipo de aviso desconocido para tu rol',
    }));
  if (details.length > 0) {
    throw new ValidationError('Los avisos indicados no se pueden configurar', details);
  }
}

export async function updatePreferences(user, { theme, notificationsByType }) {
  const preference = await Preference.findOne({ where: { userId: user.id } });
  if (!preference) throw new NotFoundError('No se encontraron las preferencias');
  if (theme !== undefined) preference.theme = theme;
  if (notificationsByType !== undefined) {
    assertConfigurableTypes(user, notificationsByType);
    preference.notificationsByType = notificationsByType;
  }
  await preference.save();
  return getPreferences(user);
}

// ---------- favoritos (C25) ----------

export async function listFavorites(user) {
  const lines = await Line.findAll({
    include: { model: User, where: { id: user.id }, attributes: [] },
    order: [['code', 'ASC']],
  });
  const stops = await Stop.findAll({
    include: { model: User, where: { id: user.id }, attributes: [] },
    order: [['code', 'ASC']],
  });
  return { lines, stops };
}

export async function addFavoriteLine(user, lineId) {
  const line = await Line.findByPk(lineId);
  if (!line) throw new NotFoundError('La línea no existe');
  await user.addLine(line.id);
  return { added: true };
}

export async function removeFavoriteLine(user, lineId) {
  await user.removeLine(lineId);
  return { removed: true };
}

export async function addFavoriteStop(user, stopId) {
  const stop = await Stop.findByPk(stopId);
  if (!stop) throw new NotFoundError('El paradero no existe');
  await user.addStop(stop.id);
  return { added: true };
}

export async function removeFavoriteStop(user, stopId) {
  await user.removeStop(stopId);
  return { removed: true };
}
