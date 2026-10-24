import { describe, expect, it } from 'vitest';
import { parsePagination, toPagedList } from '../src/shared/pagination.js';
import { isForceRequested } from '../src/shared/force.js';

describe('paginación', () => {
  it('usa página 1 y 20 por página por defecto (C32)', () => {
    expect(parsePagination({})).toEqual({ page: 1, pageSize: 20, limit: 20, offset: 0 });
  });

  it('calcula limit y offset', () => {
    expect(parsePagination({ page: '3', pageSize: '10' })).toEqual({
      page: 3,
      pageSize: 10,
      limit: 10,
      offset: 20,
    });
  });

  it('acota valores fuera de rango', () => {
    expect(parsePagination({ page: '0', pageSize: '500' })).toEqual({
      page: 1,
      pageSize: 100,
      limit: 100,
      offset: 0,
    });
  });

  it('devuelve la lista con el formato oficial', () => {
    const result = toPagedList([{ id: 1 }], 57, { page: 2, pageSize: 20 });
    expect(result).toEqual({ items: [{ id: 1 }], total: 57, page: 2, pageSize: 20 });
  });
});

describe('force=true', () => {
  it('solo acepta la cadena exacta "true"', () => {
    expect(isForceRequested({ force: 'true' })).toBe(true);
    expect(isForceRequested({ force: '1' })).toBe(false);
    expect(isForceRequested({})).toBe(false);
  });

  it('lee el query de la solicitud y trata cualquier otro valor como ausente', () => {
    expect(isForceRequested({ query: { force: 'true' } })).toBe(true);
    for (const force of ['false', '0', '1', 'si', '', undefined, ['true', 'true']]) {
      expect(isForceRequested({ query: { force } })).toBe(false);
    }
    expect(isForceRequested({ query: {} })).toBe(false);
  });
});
