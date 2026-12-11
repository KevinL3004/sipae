import { describe, expect, it } from 'vitest';
import { origenesPermitidos, validarEntorno } from './env.js';

const base = {
  DB_HOST: 'h', DB_PORT: '5432', DB_USER: 'u', DB_PASSWORD: 'p', DB_NAME: 'n',
  JWT_SECRET: 'a'.repeat(32),
};

describe('validarEntorno', () => {
  it('acepta una configuración completa', () => {
    expect(validarEntorno(base)).toBe(base);
  });
  it('falla si falta una variable obligatoria', () => {
    expect(() => validarEntorno({ ...base, DB_HOST: '' })).toThrow(/DB_HOST/);
  });
  it('falla con un secreto corto', () => {
    expect(() => validarEntorno({ ...base, JWT_SECRET: 'corto' })).toThrow(/32/);
  });
  it('ya no pide el secreto del refresh token', () => {
    expect(validarEntorno(base)).toBe(base);
  });
});

describe('origenesPermitidos', () => {
  it('separa por coma y quita la barra final', () => {
    expect(origenesPermitidos('https://a.com/, https://b.com')).toEqual(['https://a.com', 'https://b.com']);
  });
  it('devuelve vacío si no hay valor', () => {
    expect(origenesPermitidos(undefined)).toEqual([]);
  });
});
