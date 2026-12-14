/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { foregroundPresentation } from './pushPresentation.ts';

describe('foregroundPresentation', () => {
  it('suprime el aviso en primer plano para STOP_REQUESTED', () => {
    assert.deepEqual(foregroundPresentation('STOP_REQUESTED'), {
      shouldShowBanner: false,
      shouldShowList: false,
      shouldPlaySound: false,
      shouldSetBadge: false,
    });
  });

  it('muestra banner y lista sin sonido ni badge para otros tipos o valores faltantes', () => {
    const expected = {
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    };
    assert.deepEqual(foregroundPresentation('STOP_NEXT'), expected);
    assert.deepEqual(foregroundPresentation('NEW_INCIDENT'), expected);
    assert.deepEqual(foregroundPresentation(undefined), expected);
    assert.deepEqual(foregroundPresentation(null), expected);
    assert.deepEqual(foregroundPresentation(123), expected);
    assert.deepEqual(foregroundPresentation('stop_requested'), expected);
  });
});
