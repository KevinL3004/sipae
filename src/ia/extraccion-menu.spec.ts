import { describe, expect, it } from 'vitest';
import { aRenglones, nombreGrupo, validarExtraccion, type ExtraccionMenu } from './extraccion-menu.js';

const base: ExtraccionMenu = {
  departamento: 'Totonicapán',
  niveles: ['preprimaria', 'primaria'],
  modalidad: null,
  anio: 2025,
  monto_diario_q: 6,
  porciones_receta: 40,
  observaciones: null,
  menus: [{
    numero: 1,
    nombre: 'Ponche de frutas, huevo duro y espagueti con salsa, y banano',
    preparaciones: [
      {
        tipo: 'alimento_solido', nombre: 'Huevo duro y espagueti con salsa', porcion: '¾ de taza',
        ingredientes: [
          { alimento: 'Fideos espagueti', cantidad: 7, presentacion: 'Paquetes de 200 gramos', unidad: 'paquete', al_gusto: false },
          { alimento: 'Tomillo', cantidad: null, presentacion: null, unidad: null, al_gusto: true },
          { alimento: '  ', cantidad: 1, presentacion: null, unidad: null, al_gusto: false },
        ],
      },
    ],
  }],
};

describe('extracción de menús', () => {
  it('convierte la lectura en renglones editables', () => {
    const renglones = aRenglones(base);
    expect(renglones).toHaveLength(2);
    expect(renglones[0]).toMatchObject({
      opcionCodigo: 'M1',
      grupoBeneficiario: 'Preprimaria y Primaria',
      preparacion: 'Alimento sólido: Huevo duro y espagueti con salsa',
      alimentoNombre: 'Fideos espagueti',
      presentacion: 'Paquetes de 200 gramos',
      cantidad: 7,
      unidad: 'paquete',
      porcionesReceta: 40,
    });
  });

  it('guarda "al gusto" con cantidad 0 en lugar de inventar una cantidad', () => {
    const tomillo = aRenglones(base)[1];
    expect(tomillo.cantidad).toBe(0);
    expect(tomillo.unidad).toBe('al gusto');
  });

  it('rechaza respuestas con forma inesperada y descarta niveles desconocidos', () => {
    expect(() => validarExtraccion({ menus: 'x' })).toThrow();
    expect(validarExtraccion({ ...base, niveles: ['primaria', 'universidad'] }).niveles).toEqual(['primaria']);
  });

  it('nombra el grupo según los niveles', () => {
    expect(nombreGrupo([])).toBe('Todos los niveles');
    expect(nombreGrupo(['basico', 'diversificado'])).toBe('Básico y Diversificado');
  });
});
