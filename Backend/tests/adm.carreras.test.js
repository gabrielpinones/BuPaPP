import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { sequelize, applySqlitePragmas } from '../src/db/connection.js';
import { createMigrator, createSeeder } from '../src/db/migrator.js';
import { OperationSettings, User } from '../src/db/models/index.js';
import { updateOperationSettings } from '../src/modules/adm/metrics.service.js';

// Carrera en la configuración operativa (C74): la validación lost > stale lee
// la fila y escribe después; dos PUT simultáneos válidos por separado no deben
// dejar el par invertido.

let admin;

beforeAll(async () => {
  await applySqlitePragmas(sequelize);
  await createMigrator(sequelize).up();
  await createSeeder(sequelize).up();
  admin = await User.findOne({ where: { email: 'admin@voybus.cl' } });
});

afterEach(async () => {
  await OperationSettings.update(
    { staleLocationSeconds: 30, lostLocationSeconds: 120 },
    { where: {} },
  );
});

afterAll(async () => {
  await sequelize.close();
});

describe('umbrales de ubicación con cambios simultáneos (C74)', () => {
  it('stale 100 y lost 90 a la vez: se aplica uno y el otro da error de validación', async () => {
    const results = await Promise.allSettled([
      updateOperationSettings({ staleLocationSeconds: 100 }, admin),
      updateOperationSettings({ lostLocationSeconds: 90 }, admin),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const [rejected] = results.filter((result) => result.status === 'rejected');
    expect(rejected.reason).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [expect.objectContaining({ path: 'lostLocationSeconds' })],
    });
    const settings = await OperationSettings.findOne();
    expect(settings.lostLocationSeconds).toBeGreaterThan(settings.staleLocationSeconds);
  });
});
