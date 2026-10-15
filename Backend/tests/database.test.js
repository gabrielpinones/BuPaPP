import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { Sequelize } from 'sequelize';
import { applySqlitePragmas } from '../src/db/connection.js';

// SQLite en archivo temporal: el modo WAL no aplica a bases :memory:.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'voybus-test-'));
const storage = path.join(tmpDir, 'test.sqlite');
const sequelize = new Sequelize({
  dialect: 'sqlite',
  storage,
  logging: false,
  pool: { max: 1 },
});

afterAll(async () => {
  await sequelize.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('SQLite en modo WAL con claves foráneas activas', () => {
  it('activa el modo WAL', async () => {
    await sequelize.authenticate();
    await applySqlitePragmas(sequelize);
    const [[row]] = await sequelize.query('PRAGMA journal_mode;');
    expect(row.journal_mode).toBe('wal');
  });

  it('hace cumplir las claves foráneas', async () => {
    await sequelize.query('CREATE TABLE parent (id INTEGER PRIMARY KEY)');
    await sequelize.query(
      'CREATE TABLE child (id INTEGER PRIMARY KEY, parent_id INTEGER REFERENCES parent(id))',
    );
    await expect(sequelize.query('INSERT INTO child (parent_id) VALUES (999)')).rejects.toThrow();
  });
});
