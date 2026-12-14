// Vista pública del usuario para las respuestas de la API. Incluye correo y
// teléfono porque solo se devuelve al propio usuario (perfil y login).
export function toPublicUser(user) {
  return {
    id: user.id,
    role: user.role,
    name: user.name,
    alias: user.alias,
    email: user.email,
    phone: user.phone,
    authProvider: user.authProvider,
    photoUrl: user.photoUrl,
    verifiedAt: user.verifiedAt,
    twoFactorEnabled: user.twoFactorEnabled,
    createdAt: user.createdAt,
  };
}
