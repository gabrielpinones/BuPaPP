import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcrypt';
import sharp from 'sharp';
import { PROFILE_PHOTO, VERIFICATION_CODE } from '../../config/constants.js';
import { Line, Preference, Stop, User, VerificationToken } from '../../db/models/index.js';
import {
  ConflictError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../../shared/errors.js';
import { sendVerificationCodeEmail } from '../../shared/mailer.js';
import { configurableTypes, LOCKED_TYPES } from '../ntf/preferences.js';
import { toPublicUser } from './serializers.js';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';

// Perfil, foto, correo y preferencias (ACC-05, ACC-06, C22, C23, C24).

const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const safeEqual = (a, b) => {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && timingSafeEqual(ba, bb);
};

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

function uploadsDir() {
  const dir = path.resolve(process.cwd(), 'uploads', 'profiles');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function photoPublicUrl(userId) {
  return `/uploads/profiles/${userId}.jpg`;
}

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
  const filePath = path.join(uploadsDir(), `${user.id}.jpg`);
  // Reescalada a 512 × 512 y sin metadatos (sharp los elimina por defecto).
  await image
    .resize(PROFILE_PHOTO.SIZE_PX, PROFILE_PHOTO.SIZE_PX, { fit: 'cover' })
    .jpeg({ quality: 85 })
    .toFile(filePath);
  user.photoUrl = photoPublicUrl(user.id);
  await user.save();
  return profileOf(user);
}

export async function removeProfilePhoto(user) {
  if (user.photoUrl) {
    const filePath = path.join(uploadsDir(), `${user.id}.jpg`);
    await fs.promises.rm(filePath, { force: true });
    user.photoUrl = null;
    await user.save();
  }
  return profileOf(user);
}

// ---------- cambio de correo (C24) ----------

export async function requestEmailChange(user, { newEmail, password }) {
  if (!user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new UnauthorizedError('La contraseña no es correcta');
  }
  const normalized = newEmail.trim().toLowerCase();
  if (normalized === user.email) {
    throw new ValidationError('El correo nuevo es igual al actual');
  }
  const taken = await User.findOne({ where: { email: normalized } });
  if (taken && taken.id !== user.id) {
    throw new ConflictError('Ya existe una cuenta con ese correo');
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
  if (!record || record.expiresAt <= new Date()) {
    throw new UnauthorizedError('El código venció; solicita el cambio de nuevo');
  }
  if (!safeEqual(record.tokenHash, sha256(code))) {
    throw new UnauthorizedError('El código no es válido');
  }
  record.usedAt = new Date();
  await record.save();
  user.email = record.pendingValue; // el nuevo correo ya quedó verificado
  await user.save();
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
