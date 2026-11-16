import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { Sequelize } from 'sequelize';

// Prueba de punta a punta sobre un archivo SQLite temporal: migra, siembra,
// deshace y rehace, usando los mismos scripts de npm que usa el equipo.
const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'voybus-migrations-'));
const storage = path.join(tmpDir, 'e2e.sqlite');

const env = {
  ...process.env,
  DB_DIALECT: 'sqlite',
  DB_STORAGE: storage,
  LOG_LEVEL: 'error',
};

const run = (script, args = []) =>
  execFileSync('node', [script, ...args], { cwd: backendRoot, env, stdio: 'pipe' }).toString();

describe('migración y seeder de operation_settings', () => {
  it('migra, siembra, deshace y rehace', async () => {
    const migrateOut = run('scripts/migrate.js');
    expect(migrateOut).toContain('001-operation-settings.js');

    const seedOut = run('scripts/seed.js');
    expect(seedOut).toContain('001-operation-settings.js');

    const sequelize = new Sequelize({ dialect: 'sqlite', storage, logging: false });
    const [rows] = await sequelize.query('SELECT * FROM operation_settings');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      tolerance_minutes: 5,
      stale_location_seconds: 30,
      lost_location_seconds: 120,
      stop_pass_radius_m: 40,
      min_request_distance_m: 150,
    });

    // umzug down() revierte un solo paso por invocación: se deshacen todas
    // las migraciones hasta volver a la 001.
    let undoOut = '';
    for (let i = 0; i < 20; i += 1) {
      const out = run('scripts/migrate.js', ['--undo']);
      undoOut += out;
      if (out.includes('Nada que deshacer')) break;
    }
    expect(undoOut).toContain('Revertida: 001-operation-settings.js');
    const [tables] = await sequelize.query(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'operation_settings'",
    );
    expect(tables).toHaveLength(0);

    run('scripts/migrate.js');
    const [tablesAgain] = await sequelize.query(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'operation_settings'",
    );
    expect(tablesAgain).toHaveLength(1);

    // La fila por defecto se restaura aunque el seeder ya esté registrado.
    const reseedOut = run('scripts/seed.js');
    expect(reseedOut).toContain('restaurada');
    const [rowsAgain] = await sequelize.query('SELECT * FROM operation_settings');
    expect(rowsAgain).toHaveLength(1);

    await sequelize.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});
