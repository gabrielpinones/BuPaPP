// Uso: node .github/scripts/npm-audit.mjs <carpeta> [paquete-aceptado ...]
// Falla si `npm audit` encuentra dependencias de producción con severidad alta o crítica,
// salvo los paquetes aceptados por nombre. Cada excepción debe justificarse donde se pasa.
import { spawnSync } from 'node:child_process';

const [dir, ...accepted] = process.argv.slice(2);
if (!dir) {
  console.error('Falta la carpeta del paquete a auditar.');
  process.exit(2);
}

const result = spawnSync('npm', ['audit', '--omit=dev', '--json'], { cwd: dir, encoding: 'utf8' });
if (result.error) {
  console.error(`No se pudo ejecutar npm audit en ${dir}: ${result.error.message}`);
  process.exit(2);
}

let report;
try {
  report = JSON.parse(result.stdout);
} catch {
  console.error(`npm audit no devolvió JSON en ${dir}:\n${result.stderr}`);
  process.exit(2);
}

if (report.error) {
  console.error(
    `npm audit falló en ${dir}: ${report.error.summary ?? JSON.stringify(report.error)}`,
  );
  process.exit(2);
}

const serious = Object.values(report.vulnerabilities ?? {}).filter(
  (v) => v.severity === 'high' || v.severity === 'critical',
);
const blocking = serious.filter((v) => !accepted.includes(v.name));

for (const v of serious) {
  const mark = accepted.includes(v.name) ? 'aceptada' : 'BLOQUEA ';
  console.log(`${mark} ${v.severity.padEnd(8)} ${v.name} (${v.range})`);
}
console.log(`${dir}: ${serious.length} altas o críticas, ${blocking.length} sin aceptar.`);
process.exit(blocking.length > 0 ? 1 : 0);
