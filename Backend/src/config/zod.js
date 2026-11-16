import { z } from 'zod';

// Mensajes por defecto de zod en español (C28). Los mensajes propios de cada
// esquema tienen prioridad sobre este idioma. Se importa desde env.js, el
// primer módulo que valida, para que rija desde el arranque.
z.config(z.locales.es());
