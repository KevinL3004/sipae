import { describe, expect, it } from 'vitest';
import { calcularCuadre, compararAlimentos, fechaDmy, type CompraCuadre, type DatosCuadre } from './cuadre-calculo.js';

const proveedor = (acreditadoMaga = false) => ({ id: 'p1', nombre: 'Abarrotes', nit: '123', acreditadoMaga });

const compra = (parcial: Partial<CompraCuadre> = {}): CompraCuadre => ({
  id: 'c1', fecha: '2026-12-10', estado: 'verificada', totalQ: 100, numeroFactura: 'F-1', autorizacionFel: null,
  facturaAdjunta: true, recibida: true, proveedor: proveedor(),
  items: [{ alimentoId: 'arroz', alimento: 'Arroz', cantidad: 10, unidad: 'lb', subtotalQ: 100 }],
  ...parcial,
});

const datos = (parcial: Partial<DatosCuadre> = {}): DatosCuadre => ({
  escuela: { nombre: 'EORM', codigoMineduc: '08-01-0001-43', municipio: 'Toto', departamento: 'Toto', matriculaActual: 100 },
  asignacion: { montoTotalQ: 1000, periodoInicio: '2026-12-01', periodoFin: '2026-12-10', inscritos: 120, diasEfectivos: 8 },
  compras: [compra()],
  plan: [{ alimentoId: 'arroz', alimento: 'Arroz', cantidad: 10, unidad: 'lb', subtotalQ: 100 }],
  inventario: [],
  minimoAgriculturaFamiliar: 50,
  hoy: '2026-12-12',
  generadoEn: '2026-12-12T00:00:00Z',
  ...parcial,
});

describe('calcularCuadre', () => {
  it('cuenta solo las compras verificadas como gasto', () => {
    const r = calcularCuadre(datos({
      compras: [
        compra(),
        compra({ id: 'c2', estado: 'registrada', totalQ: 40 }),
        compra({ id: 'c3', estado: 'rechazada', totalQ: 25 }),
      ],
    }));
    expect(r.totales).toMatchObject({ asignadoQ: 1000, gastadoQ: 100, porVerificarQ: 40, rechazadoQ: 25, saldoQ: 900, ejecucionPct: 10 });
    expect(r.facturas).toHaveLength(1);
    expect(r.estudiantes).toBe(120);
  });

  it('no deja cerrar con compras por verificar', () => {
    const r = calcularCuadre(datos({ compras: [compra({ estado: 'registrada', totalQ: 50 })] }));
    expect(r.bloqueos).toHaveLength(1);
    expect(r.bloqueos[0]).toContain('Q50.00');
  });

  it('sin compras pendientes no hay bloqueos', () => {
    expect(calcularCuadre(datos()).bloqueos).toEqual([]);
  });

  it('calcula agricultura familiar sobre lo gastado', () => {
    const r = calcularCuadre(datos({
      compras: [
        compra({ totalQ: 60, proveedor: proveedor(true) }),
        compra({ id: 'c2', totalQ: 40, proveedor: { ...proveedor(), id: 'p2', nombre: 'Tienda' } }),
      ],
    }));
    expect(r.agriculturaFamiliar).toMatchObject({ porcentaje: 60, cumple: true, familiarQ: 60, totalQ: 100 });
    expect(r.proveedores.map(p => p.proveedor)).toEqual(['Abarrotes', 'Tienda']);
  });

  it('avisa si el periodo no ha terminado, con la fecha en dd/mm/aaaa', () => {
    const r = calcularCuadre(datos({ asignacion: { ...datos().asignacion, periodoFin: '2026-12-16' } }));
    expect(r.alertas.some(a => a.includes('16/12/2026'))).toBe(true);
  });

  it('avisa de facturas sin número ni archivo', () => {
    const r = calcularCuadre(datos({ compras: [compra({ numeroFactura: null, facturaAdjunta: false })] }));
    expect(r.conteo).toMatchObject({ sinNumeroFactura: 1, sinArchivoFactura: 1 });
  });
});

describe('compararAlimentos', () => {
  const plan = [
    { alimentoId: 'arroz', alimento: 'Arroz', cantidad: 10, unidad: 'lb', subtotalQ: 100 },
    { alimentoId: 'frijol', alimento: 'Frijol', cantidad: 5, unidad: 'lb', subtotalQ: 50 },
    { alimentoId: 'huevo', alimento: 'Huevo', cantidad: 30, unidad: 'unidad', subtotalQ: 45 },
  ];

  it('marca completo, faltante, de más y fuera del plan', () => {
    const filas = compararAlimentos(plan, [compra({
      items: [
        { alimentoId: 'arroz', alimento: 'Arroz', cantidad: 10, unidad: 'LB ', subtotalQ: 100 },
        { alimentoId: 'frijol', alimento: 'Frijol', cantidad: 3, unidad: 'lb', subtotalQ: 30 },
        { alimentoId: 'huevo', alimento: 'Huevo', cantidad: 36, unidad: 'unidad', subtotalQ: 54 },
        { alimentoId: 'sal', alimento: 'Sal', cantidad: 1, unidad: 'lb', subtotalQ: 3 },
      ],
    })]);
    const estado = Object.fromEntries(filas.map(f => [f.alimento, f.estado]));
    expect(estado).toEqual({ Arroz: 'completo', Frijol: 'faltante', Huevo: 'de_mas', Sal: 'fuera_de_plan' });
    expect(filas.find(f => f.alimento === 'Frijol')?.diferencia).toBe(-2);
  });

  it('marca unidad distinta cuando se compró en otra unidad', () => {
    const filas = compararAlimentos(plan.slice(0, 1), [compra({
      items: [{ alimentoId: 'arroz', alimento: 'Arroz', cantidad: 1, unidad: 'qq', subtotalQ: 350 }],
    })]);
    expect(filas.map(f => f.estado)).toEqual(['unidad_distinta', 'unidad_distinta']);
  });
});

describe('fechaDmy', () => {
  it('convierte fechas ISO', () => {
    expect(fechaDmy('2026-12-16')).toBe('16/12/2026');
    expect(fechaDmy('2026-12-16T10:00:00Z')).toBe('16/12/2026');
  });
});
