import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { columna, crearXlsx, nombreHoja, xml } from './xlsx.js';

describe('xlsx', () => {
  it('nombra columnas como Excel', () => {
    expect([0, 25, 26, 27, 701, 702].map(columna)).toEqual(['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA']);
  });

  it('escapa texto y quita caracteres que XML no admite', () => {
    expect(xml('a<b & "c"\u0001')).toBe('a&lt;b &amp; &quot;c&quot;');
  });

  it('limpia y no repite nombres de hoja', () => {
    const usados = new Set<string>();
    expect(nombreHoja('Por: proveedor?', usados)).toBe('Por  proveedor');
    expect(nombreHoja('por  proveedor', usados)).toBe('por  proveedor 2');
    expect(nombreHoja('x'.repeat(40), usados)).toHaveLength(31);
  });

  it('arma un libro con hojas, texto, números y estilos', () => {
    const libro = crearXlsx([
      { nombre: 'Resumen', filas: [['Concepto', 'Monto'], ['Asignado', { valor: 28800, estilo: 'moneda' }]], anchos: [20, 12] },
      { nombre: 'Otra', filas: [['<script>']] },
    ]);
    const archivos = unzipSync(new Uint8Array(libro));
    expect(Object.keys(archivos)).toEqual(expect.arrayContaining([
      '[Content_Types].xml', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml',
    ]));
    const hoja1 = strFromU8(archivos['xl/worksheets/sheet1.xml']);
    expect(hoja1).toContain('<v>28800</v>');
    expect(hoja1).toContain('Asignado');
    expect(strFromU8(archivos['xl/worksheets/sheet2.xml'])).toContain('&lt;script&gt;');
    expect(strFromU8(archivos['xl/styles.xml'])).toContain('cellStyles');
  });
});
