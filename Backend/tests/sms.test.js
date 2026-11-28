import { afterEach, describe, expect, it, vi } from 'vitest';
import { env } from '../src/config/env.js';
import { logger } from '../src/config/logger.js';
import { assertSmsAvailable, sendSmsCode } from '../src/shared/sms.js';

// SMS simulado: en desarrollo y pruebas escribe el código en el log (convención
// del documento de decisiones); en producción no hay proveedor, así que el
// código no debe llegar al log y el envío responde 503.

const original = env.NODE_ENV;

afterEach(() => {
  env.NODE_ENV = original;
  vi.restoreAllMocks();
});

describe('sendSmsCode', () => {
  it('fuera de producción escribe el código en el log, como pide el documento', async () => {
    const info = vi.spyOn(logger, 'info').mockImplementation(() => {});
    for (const NODE_ENV of ['development', 'test']) {
      env.NODE_ENV = NODE_ENV;
      await expect(
        sendSmsCode({ to: '+56912345678', code: '123456', purpose: 'PHONE_VERIFICATION' }),
      ).resolves.toBe(true);
    }
    expect(info).toHaveBeenCalledTimes(2);
    expect(info.mock.calls[0][0]).toContain('123456');
  });

  it('en producción responde 503 y el código no llega a ningún log', async () => {
    env.NODE_ENV = 'production';
    const spies = ['info', 'warn', 'error', 'debug', 'http'].map((level) =>
      vi.spyOn(logger, level).mockImplementation(() => {}),
    );
    await expect(
      sendSmsCode({ to: '+56912345678', code: '654321', purpose: 'PASSWORD_RESET' }),
    ).rejects.toMatchObject({ status: 503, code: 'SMS_NOT_CONFIGURED' });
    expect(() => assertSmsAvailable()).toThrow(/SMS/);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});
