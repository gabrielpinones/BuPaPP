const MAX_LENGTH = 2048;
const AUTH_PATHS = new Set(['/login', '/register', '/recuperar']);

/**
 * Destino interno seguro para redirigir después de entrar. Devuelve '/' si el valor no es una ruta
 * interna: no es texto, está vacío o es largo, no empieza con una sola «/», trae «\», un carácter de
 * control o un espacio (los navegadores borran tabulaciones y saltos al leer una URL: «/\t/evil.com»
 * pasaría a ser «//evil.com»), o tiene un esquema «xxx:». Tampoco devuelve las pantallas de acceso
 * (comparadas ya normalizadas), para no dar vueltas en bucle. El valor llega ya decodificado por el router;
 * el que se devuelve es el original, sin cambios.
 */
export function safeNext(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_LENGTH) return '/';
  if (raw[0] !== '/') return '/';
  if (raw[1] === '/' || raw[1] === '\\') return '/';
  if (raw.includes('\\')) return '/';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) return '/';
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) return '/';
  return AUTH_PATHS.has(normalizedPath(raw)) ? '/' : raw;
}

/**
 * Ruta del destino tal como la resolvería el router: decodificada, sin segmentos «.» ni «..», sin
 * grupos «(xxx)» y en minúsculas. Así «/./login», «/x/../login» y «/(auth)/recuperar» no se saltan el filtro.
 */
function normalizedPath(raw: string): string {
  let path = raw.split(/[?#]/)[0];
  for (let i = 0; i < 5; i += 1) {
    try {
      const decoded = decodeURIComponent(path);
      if (decoded === path) break;
      path = decoded;
    } catch {
      break;
    }
  }
  const segments: string[] = [];
  for (const segment of path.split('/')) {
    if (segment === '' || segment === '.' || /^\(.*\)$/.test(segment)) continue;
    if (segment === '..') segments.pop();
    else segments.push(segment);
  }
  return `/${segments.join('/')}`.toLowerCase();
}

/** Parámetro `next` para pasar el destino a otra pantalla de acceso (nada si es '/'). */
export function nextParams(raw: unknown): { next?: string } {
  const next = safeNext(raw);
  return next === '/' ? {} : { next };
}
