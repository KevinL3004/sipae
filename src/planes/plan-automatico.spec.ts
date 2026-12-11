import { describe, expect, it } from 'vitest';
import {
  calcularCompras, diasHabiles, indicadorAgriculturaFamiliar, lunesDe, ordenarOpciones,
  precioEnUnidad, redondearCompra, resumenSemanas, rotarMenus, sugerirProveedores, unidadBase,
  type AlimentoCatalogo, type RenglonReceta,
} from './plan-automatico.js';

const alimento = (datos: Partial<AlimentoCatalogo> & { id: string }): AlimentoCatalogo => ({
  nombre: datos.id, precioRefQ: null, unidadInventario: 'lb', tipoCompra: 'no_perecedero',
  origenCompra: 'por_definir', diasVidaUtil: null, ...datos,
});
const renglon = (datos: Partial<RenglonReceta>): RenglonReceta => ({
  opcionCodigo: 'M1', alimentoId: 'arroz', alimentoNombre: 'Arroz', cantidad: 4, unidad: 'lb',
  porcionesReceta: 40, origenCompra: 'por_definir', ...datos,
});

describe('días y rotación', () => {
  it('cuenta solo lunes a viernes y se detiene en los días efectivos', () => {
    // 2027-01-15 es viernes: lunes 18 a viernes 22, y lunes 25.
    expect(diasHabiles('2027-01-15', '2027-01-31', 4)).toEqual(['2027-01-15', '2027-01-18', '2027-01-19', '2027-01-20']);
    expect(diasHabiles('2027-01-16', '2027-01-17', 5)).toEqual([]);
  });

  it('ordena M10 después de M2 y rota los menús', () => {
    expect(ordenarOpciones(['M10', 'M2', 'M1', 'M2'])).toEqual(['M1', 'M2', 'M10']);
    expect(rotarMenus(['a', 'b', 'c'], ['M1', 'M2']).map(d => d.opcionCodigo)).toEqual(['M1', 'M2', 'M1']);
    expect(lunesDe('2027-01-24')).toBe('2027-01-18');
  });
});

describe('unidades y precios', () => {
  it('lleva onzas, gramos y kilos a libras', () => {
    expect(unidadBase('Onzas')).toEqual({ unidad: 'lb', factor: 1 / 16 });
    expect(unidadBase('kg')?.factor).toBeCloseTo(2.2046, 3);
    expect(unidadBase('al gusto')).toBeNull();
    expect(unidadBase('Unidades')).toEqual({ unidad: 'unidad', factor: 1 });
  });

  it('redondea hacia arriba: libras a centésimas, paquetes y unidades a enteros', () => {
    expect(redondearCompra(10.501, 'lb')).toBe(10.51);
    expect(redondearCompra(20.2, 'paquete')).toBe(21);
    expect(redondearCompra(30, 'unidad')).toBe(30);
  });

  it('pasa el precio de referencia a la unidad de compra', () => {
    expect(precioEnUnidad(alimento({ id: 'a', precioRefQ: 4.5 }), 'lb')).toBe(4.5);
    expect(precioEnUnidad(alimento({ id: 'a', precioRefQ: 11, unidadInventario: 'kg' }), 'lb')).toBe(4.99);
    expect(precioEnUnidad(alimento({ id: 'a', precioRefQ: 1, unidadInventario: 'unidad' }), 'lb')).toBeNull();
  });
});

describe('cantidades y calendario de compras', () => {
  const dias = [
    { fecha: '2027-01-18', opcionCodigo: 'M1' }, { fecha: '2027-01-19', opcionCodigo: 'M2' },
    { fecha: '2027-01-25', opcionCodigo: 'M1' },
  ];
  const alimentos = new Map([
    ['arroz', alimento({ id: 'arroz', nombre: 'Arroz', precioRefQ: 4.5 })],
    ['tomate', alimento({ id: 'tomate', nombre: 'Tomate', tipoCompra: 'perecedero', origenCompra: 'agricultura_familiar' })],
    ['huevo', alimento({ id: 'huevo', nombre: 'Huevo', unidadInventario: 'unidad', tipoCompra: 'por_definir' })],
  ]);
  const renglones = [
    renglon({}),
    renglon({ alimentoId: 'tomate', alimentoNombre: 'Tomate', cantidad: 8, unidad: 'onzas' }),
    renglon({ opcionCodigo: 'M2', alimentoId: 'huevo', alimentoNombre: 'Huevo', cantidad: 40, unidad: 'unidad' }),
    renglon({ opcionCodigo: 'M2', alimentoId: 'sal', alimentoNombre: 'Sal', cantidad: 0, unidad: 'al gusto' }),
    renglon({ opcionCodigo: 'M2', alimentoId: null, alimentoNombre: 'Canela', cantidad: 1, unidad: 'oz' }),
  ];

  it('multiplica receta ÷ 40 × estudiantes, junta lo no perecedero y separa lo perecedero por semana', () => {
    const r = calcularCompras({ dias, renglones, estudiantes: 30, alimentos, inventario: new Map() });
    // Arroz: 4 lb ÷ 40 × 30 = 3 lb por día de M1, dos días = 6 lb, una sola compra el primer día.
    expect(r.items.find(i => i.alimentoId === 'arroz')).toMatchObject({ cantidad: 6, fechaCompra: '2027-01-18', frecuencia: 'unica', precioUnitarioQ: 4.5 });
    // Tomate: 8 oz ÷ 40 × 30 = 0.375 lb por semana, el día que se usa.
    const tomates = r.items.filter(i => i.alimentoId === 'tomate');
    expect(tomates.map(t => [t.fechaCompra, t.cantidad])).toEqual([['2027-01-18', 0.38], ['2027-01-25', 0.38]]);
    expect(tomates[0].origenCompra).toBe('agricultura_familiar');
    // Huevo sin clasificar: se programa por semana y se avisa; unidades enteras.
    expect(r.items.find(i => i.alimentoId === 'huevo')).toMatchObject({ cantidad: 30, frecuencia: 'semanal' });
    expect(r.items.find(i => i.alimentoId === 'huevo')?.observacion).toContain('perecedero');
    expect(r.aCriterio).toEqual([]);
    expect(r.sinCatalogo).toEqual(['Canela', 'Sal']);
  });

  it('descuenta el inventario de las primeras compras', () => {
    const r = calcularCompras({ dias, renglones: [renglon({})], estudiantes: 30, alimentos, inventario: new Map([['arroz', 2.5]]) });
    expect(r.items[0].cantidad).toBe(3.5);
    expect(r.items[0].observacion).toContain('2.5 lb');
    const todo = calcularCompras({ dias, renglones: [renglon({})], estudiantes: 30, alimentos, inventario: new Map([['arroz', 50]]) });
    expect(todo.items).toEqual([]);
  });

  it('lista aparte lo que va al gusto', () => {
    const conSal = new Map(alimentos).set('sal', alimento({ id: 'sal', nombre: 'Sal' }));
    const r = calcularCompras({ dias, renglones, estudiantes: 30, alimentos: conSal, inventario: new Map() });
    expect(r.aCriterio).toEqual(['Sal']);
  });
});

describe('presupuesto e indicadores', () => {
  it('reparte el presupuesto por días de cada semana', () => {
    const dias = [
      { fecha: '2027-01-18', opcionCodigo: 'M1' }, { fecha: '2027-01-19', opcionCodigo: 'M1' },
      { fecha: '2027-01-20', opcionCodigo: 'M1' }, { fecha: '2027-01-25', opcionCodigo: 'M1' },
    ];
    const items = [
      { cantidad: 10, precioUnitarioQ: 5, fechaCompra: '2027-01-18' },
      { cantidad: 2, precioUnitarioQ: null, fechaCompra: '2027-01-25' },
    ];
    expect(resumenSemanas(dias, items, 1000)).toEqual([
      { semana: 1, desde: '2027-01-18', hasta: '2027-01-20', dias: 3, presupuestoQ: 750, comprasQ: 50, itemsSinPrecio: 0 },
      { semana: 2, desde: '2027-01-25', hasta: '2027-01-25', dias: 1, presupuestoQ: 250, comprasQ: 0, itemsSinPrecio: 1 },
    ]);
  });

  it('calcula el porcentaje de agricultura familiar sobre lo que tiene precio', () => {
    const r = indicadorAgriculturaFamiliar([
      { cantidad: 10, precioUnitarioQ: 6, origenCompra: 'agricultura_familiar' },
      { cantidad: 10, precioUnitarioQ: 4, origenCompra: 'procesado' },
      { cantidad: 5, precioUnitarioQ: null, origenCompra: 'agricultura_familiar' },
    ], 50);
    expect(r).toMatchObject({ porcentaje: 60, cumple: true, familiarQ: 60, totalConPrecioQ: 100, sinClasificarQ: 0 });
    expect(indicadorAgriculturaFamiliar([], 50).cumple).toBe(false);
  });

  it('sugiere primero proveedores acreditados por MAGA y del mismo municipio', () => {
    const proveedores = [
      { id: '1', nombre: 'Abarrotes', productosQueProvee: 'arroz, azúcar', acreditadoMaga: false, municipio: 'Totonicapán' },
      { id: '2', nombre: 'Don Pedro', productosQueProvee: 'Frijol, arroz', acreditadoMaga: true, municipio: 'Momostenango' },
      { id: '3', nombre: 'Doña Ana', productosQueProvee: 'tomate', acreditadoMaga: true, municipio: 'Totonicapán' },
    ];
    expect(sugerirProveedores('Arroz blanco', proveedores, 'Totonicapán').map(p => p.id)).toEqual(['2', '1']);
    expect(sugerirProveedores('Tomate', proveedores, null).map(p => p.id)).toEqual(['3']);
  });
});
