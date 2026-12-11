import { describe, expect, it } from 'vitest';
import { cantidadEnInventario, tipoArchivoFactura } from './reglas-compra.js';

const con = (inicio: number[] | string, largo = 16) => {
  const b = Buffer.alloc(largo);
  (typeof inicio === 'string' ? Buffer.from(inicio, 'latin1') : Buffer.from(inicio)).copy(b);
  return b;
};

describe('tipoArchivoFactura', () => {
  it('reconoce PDF, JPEG, PNG y WebP por sus primeros bytes', () => {
    expect(tipoArchivoFactura(con('%PDF-1.7'))).toBe('application/pdf');
    expect(tipoArchivoFactura(con([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(tipoArchivoFactura(con([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(tipoArchivoFactura(con('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
  });

  it('rechaza lo demás aunque diga ser PDF', () => {
    expect(tipoArchivoFactura(con('<html><script>'))).toBeNull();
    expect(tipoArchivoFactura(Buffer.from('%PDF'))).toBeNull();
  });
});

describe('cantidadEnInventario', () => {
  it('pasa quintales, arrobas y kilos a libras', () => {
    expect(cantidadEnInventario(2, 'qq', 'lb')).toBe(200);
    expect(cantidadEnInventario(1, 'arroba', 'lb')).toBe(25);
    expect(cantidadEnInventario(1, 'kg', 'lb')).toBe(2.205);
    expect(cantidadEnInventario(32, 'onzas', 'lb')).toBe(2);
  });

  it('no inventa una conversión entre libras, litros o unidades', () => {
    expect(cantidadEnInventario(3, 'litros', 'lb')).toBeNull();
    expect(cantidadEnInventario(3, 'unidades', 'lb')).toBeNull();
    expect(cantidadEnInventario(3, 'al gusto', 'lb')).toBeNull();
    expect(cantidadEnInventario(12, 'unidad', 'unidad')).toBe(12);
  });
});
