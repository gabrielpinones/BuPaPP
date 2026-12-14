import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { Sequelize } from 'sequelize';
import { applySqlitePragmas, runTransactionsOneAtATime } from '../src/db/connection.js';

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

describe('transacciones simultáneas sobre SQLite en archivo', () => {
  const TRANSACTIONS = 40;
  // Otro archivo: la base del bloque anterior queda con tablas de prueba.
  const concurrentStorage = path.join(tmpDir, 'concurrent.sqlite');
  const concurrent = new Sequelize({
    dialect: 'sqlite',
    storage: concurrentStorage,
    logging: false,
    pool: { max: 1 },
  });
  runTransactionsOneAtATime(concurrent);

  afterAll(async () => {
    await concurrent.close();
  });

  // Lee y después escribe, como el lote de GPS: leer primero y escribir luego es
  // lo que hace fallar de inmediato (SQLITE_BUSY) a la segunda transacción.
  const readThenWrite = (counters) => async (transaction) => {
    counters.active += 1;
    counters.maxActive = Math.max(counters.maxActive, counters.active);
    const [[row]] = await concurrent.query('SELECT COUNT(*) AS n FROM visits', { transaction });
    await concurrent.query('INSERT INTO visits (seen) VALUES (?)', {
      replacements: [row.n],
      transaction,
    });
    counters.active -= 1;
  };

  it('las corre de a una y ninguna falla', async () => {
    await concurrent.query('CREATE TABLE visits (id INTEGER PRIMARY KEY, seen INTEGER)');
    const counters = { active: 0, maxActive: 0 };
    await Promise.all(
      Array.from({ length: TRANSACTIONS }, () => concurrent.transaction(readThenWrite(counters))),
    );
    const [[{ n }]] = await concurrent.query('SELECT COUNT(*) AS n FROM visits');
    expect(n).toBe(TRANSACTIONS);
    expect(counters.maxActive).toBe(1);
  });

  it('una transacción que falla se deshace y no frena a las que esperan', async () => {
    const before = (await concurrent.query('SELECT COUNT(*) AS n FROM visits'))[0][0].n;
    const failing = concurrent.transaction(async (transaction) => {
      await concurrent.query('INSERT INTO visits (seen) VALUES (-1)', { transaction });
      throw new Error('falla a propósito');
    });
    const counters = { active: 0, maxActive: 0 };
    const following = concurrent.transaction(readThenWrite(counters));
    await expect(failing).rejects.toThrow('falla a propósito');
    await expect(following).resolves.toBeUndefined();
    const [[{ n }]] = await concurrent.query('SELECT COUNT(*) AS n FROM visits');
    expect(n).toBe(before + 1); // la fallida no dejó su fila
  });
});
