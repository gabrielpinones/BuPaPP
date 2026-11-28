import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openapiDocument } from '../src/docs/openapi.js';

// Exporta el contrato de la API (el mismo documento OpenAPI que sirve /api/docs) a
// api.yml en la raíz del backend: rutas, método, parámetros, cuerpo y respuestas.
// Uso: npm run docs:export. No hay librería YAML en las dependencias; el documento
// solo tiene objetos, arreglos y escalares, y los textos van entre comillas dobles
// (JSON.stringify), que también es YAML válido.

const SIMPLE_KEY = /^[A-Za-z_][A-Za-z0-9_-]*$/;

const scalar = (value) => (typeof value === 'string' ? JSON.stringify(value) : String(value));
const key = (name) => (SIMPLE_KEY.test(name) ? name : JSON.stringify(name));
const isContainer = (value) => value !== null && typeof value === 'object';
const isEmpty = (value) =>
  Array.isArray(value) ? value.length === 0 : Object.keys(value).length === 0;

function toYaml(value, indent = 0) {
  const pad = ' '.repeat(indent);
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (!isContainer(item) || isEmpty(item)) return `${pad}- ${inline(item)}`;
        const body = toYaml(item, indent + 2);
        return `${pad}- ${body.slice(indent + 2)}`;
      })
      .join('\n');
  }
  return Object.entries(value)
    .filter(([, item]) => item !== undefined)
    .map(([name, item]) => {
      if (!isContainer(item) || isEmpty(item)) return `${pad}${key(name)}: ${inline(item)}`;
      return `${pad}${key(name)}:\n${toYaml(item, indent + 2)}`;
    })
    .join('\n');
}

function inline(value) {
  if (!isContainer(value)) return scalar(value);
  return Array.isArray(value) ? '[]' : '{}';
}

export function openapiYaml() {
  const header =
    '# Contrato de la API de VoyBus (OpenAPI 3.0). Generado con `npm run docs:export` desde\n' +
    '# src/docs/openapi.js: no se edita a mano. Las rutas son relativas a `servers` (/api/v1).\n';
  return `${header}${toYaml(openapiDocument)}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const target = new URL('../api.yml', import.meta.url);
  writeFileSync(target, openapiYaml());
  console.log(`api.yml escrito en ${fileURLToPath(target)}`);
}
