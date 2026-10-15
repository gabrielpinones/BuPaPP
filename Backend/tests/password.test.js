import { describe, expect, it } from 'vitest';
import { isValidPassword, validatePassword } from '../src/shared/password.js';

describe('regla de contraseña (C09)', () => {
  it.each(['Abcdef1!', 'Clave123$', 'Abcd1234!@#$%^&', '~Tilde9Qq'])('acepta %s', (pwd) => {
    expect(isValidPassword(pwd)).toBe(true);
  });

  it.each([
    ['Abc12!$', 'menos de 8 caracteres'],
    ['Abcdefghij12345!', 'más de 15 caracteres'],
    ['abcdefg1!', 'sin mayúscula'],
    ['ABCDEFG1!', 'sin minúscula'],
    ['Abcdefg!', 'sin número'],
    ['Abcdef12', 'sin símbolo'],
    ['Abcd 123!', 'con espacio'],
    ['Clave123á', 'carácter no ASCII'],
  ])('rechaza %s (%s)', (pwd) => {
    expect(isValidPassword(pwd)).toBe(false);
  });

  it('informa qué requisitos faltan (C21)', () => {
    const { valid, missing } = validatePassword('abc');
    expect(valid).toBe(false);
    expect(missing).toEqual(expect.arrayContaining(['LENGTH', 'UPPERCASE', 'NUMBER', 'SYMBOL']));
    expect(missing).not.toContain('LOWERCASE');
  });

  it('una contraseña válida no tiene requisitos faltantes', () => {
    expect(validatePassword('Clave123$')).toEqual({ valid: true, missing: [] });
  });
});
