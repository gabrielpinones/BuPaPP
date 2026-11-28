// Páginas simples que Express sirve para los enlaces de correo: fijar la
// contraseña nueva (recuperación, C19) y crear la del conductor (activación,
// C07). La CSP de helmet solo admite scripts del mismo origen
// (`script-src 'self'`), así que el JavaScript no va en línea: sale de
// GET /api/v1/auth/token-form.js.

export const TOKEN_FORM_SCRIPT_URL = '/api/v1/auth/token-form.js';

// El formulario envía su contenido como JSON al `action` de su propia etiqueta
// y la página muestra la respuesta de la API tal cual.
export const TOKEN_FORM_SCRIPT = `const form = document.getElementById('form');
const out = document.getElementById('out');
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form).entries());
  try {
    const response = await fetch(form.action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    out.textContent = JSON.stringify(await response.json(), null, 2);
  } catch {
    out.textContent = 'No se pudo enviar el formulario; revisa tu conexión e inténtalo de nuevo.';
  }
});
`;

// `heading` y `action` son textos fijos del servidor. El token es lo único que
// viene del cliente: llega como query y solo se refleja si es hexadecimal.
export function renderTokenPage({ heading, action, token }) {
  const safeToken = String(token ?? '').replace(/[^a-f0-9]/g, '');
  return `<!doctype html>
<html lang="es">
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>VoyBus · ${heading}</title></head>
  <body style="font-family: system-ui; max-width: 24rem; margin: 3rem auto;">
    <h1>${heading}</h1>
    <form method="post" action="${action}" id="form">
      <input type="hidden" name="token" value="${safeToken}">
      <label>Contraseña nueva<br><input name="password" type="password" minlength="8" maxlength="15" required></label><br><br>
      <label>Confirmar contraseña<br><input name="confirmPassword" type="password" minlength="8" maxlength="15" required></label><br><br>
      <button type="submit">Guardar</button>
    </form>
    <noscript><p>Activa JavaScript para completar este formulario.</p></noscript>
    <pre id="out"></pre>
    <script src="${TOKEN_FORM_SCRIPT_URL}" defer></script>
  </body>
</html>`;
}
