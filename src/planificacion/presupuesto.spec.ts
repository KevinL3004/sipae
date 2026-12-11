import { describe, expect, it } from 'vitest';
import { montoAsignacion, sugerirEscuelas, type EscuelaParaSugerir } from './presupuesto.js';
import { cantidadPorPorcion } from '../menus/menus.service.js';

const montos = { preprimaria: 6, primaria: 6, basico: 4 };
const escuela = (datos: Partial<EscuelaParaSugerir>): EscuelaParaSugerir => ({
  id: datos.nombre ?? 'x', nombre: 'Escuela', codigoMineduc: '08-01', municipio: 'Totonicapán',
  departamento: 'Totonicapán', renglon: '041', matriculaNiveles: { primaria: 100 }, ...datos,
});

describe('presupuesto por escuela', () => {
  it('multiplica inscritos por monto del nivel y días efectivos', () => {
    // (25 × 6 + 100 × 6) × 20 = 15,000
    expect(montoAsignacion({ preprimaria: 25, primaria: 100, basico: 50 }, ['preprimaria', 'primaria'], montos, 20)).toBe(15000);
  });

  it('filtra por renglón, departamento y nivel, y separa las escuelas sin datos', () => {
    const escuelas = [
      escuela({ nombre: 'B Primaria 041' }),
      escuela({ nombre: 'A Otro renglón', renglon: '043' }),
      escuela({ nombre: 'C Otro departamento', departamento: 'Quiché' }),
      escuela({ nombre: 'D Sólo básico', matriculaNiveles: { basico: 80 } }),
      escuela({ nombre: 'E Sin renglón', renglon: null }),
      escuela({ nombre: 'F Sin matrícula', matriculaNiveles: {} }),
      escuela({ nombre: 'G Tilde distinta', departamento: 'totonicapan', renglon: '042' }),
    ];
    const { sugeridas, incompletas } = sugerirEscuelas(
      escuelas, { renglones: ['041', '042'], departamento: 'Totonicapán', niveles: ['primaria'] }, montos, 10,
    );
    expect(sugeridas.map(s => s.escuela.nombre)).toEqual(['B Primaria 041', 'G Tilde distinta']);
    expect(sugeridas[0]).toMatchObject({ inscritos: 100, montoQ: 6000 });
    expect(incompletas.map(i => [i.escuela.nombre, i.falta])).toEqual([
      ['E Sin renglón', 'renglón'],
      ['F Sin matrícula', 'matrícula por nivel'],
    ]);
  });

  it('sin renglones ni departamento sugiere todas las que tienen el nivel', () => {
    const { sugeridas } = sugerirEscuelas([escuela({ renglon: null })], { renglones: [], departamento: null, niveles: ['primaria'] }, montos, 1);
    expect(sugeridas).toHaveLength(1);
  });
});

describe('cantidad por porción', () => {
  it('divide la receta entre sus porciones', () => {
    expect(cantidadPorPorcion({ cantidad: '7', porcionesReceta: 40 })).toBe(0.175);
    expect(cantidadPorPorcion({ cantidad: 2, porcionesReceta: null })).toBe(2);
  });
});
