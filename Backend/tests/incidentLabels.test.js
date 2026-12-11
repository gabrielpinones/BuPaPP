import { describe, expect, it } from 'vitest';
import { INCIDENT_TYPE, SEVERITY } from '../src/db/enums.js';
import { INCIDENT_TYPE_LABEL, SEVERITY_LABEL } from '../src/shared/incidentLabels.js';

describe('etiquetas de incidencias', () => {
  it('traduce los tres niveles de gravedad', () => {
    expect(SEVERITY_LABEL).toEqual({ LOW: 'leve', MEDIUM: 'moderada', HIGH: 'grave' });
  });

  it('cubre todos los valores de los enums', () => {
    expect(Object.keys(SEVERITY_LABEL)).toEqual(SEVERITY);
    expect(Object.keys(INCIDENT_TYPE_LABEL)).toEqual(INCIDENT_TYPE);
  });
});
