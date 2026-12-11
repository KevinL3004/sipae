import { describe, expect, it } from 'vitest';
import { FORMULARIOS_IA, esquemaFormulario, formularioIa, validarLlenado } from './formularios-ia.js';

describe('llenado de formularios con IA', () => {
  it('pide cada campo, con null permitido cuando el documento no lo dice', () => {
    const esquema = esquemaFormulario(FORMULARIOS_IA.periodo);
    expect(esquema.required).toEqual(['nombre', 'fechaInicio', 'fechaFin', 'diasEfectivos', 'minimoAgriculturaFamiliar']);
    expect((esquema.properties as any).diasEfectivos.type).toEqual(['integer', 'null']);
  });

  it('acepta lo válido y pide a la persona lo que falta o viene mal', () => {
    const r = validarLlenado(FORMULARIOS_IA.periodo, {
      nombre: '  Primer   desembolso 2027 ',
      fechaInicio: '2027-01-18',
      fechaFin: '2027-02-30', // fecha imposible
      diasEfectivos: 45.4,
      minimoAgriculturaFamiliar: 150, // fuera de rango
    });
    expect(r.campos).toEqual({ nombre: 'Primer desembolso 2027', fechaInicio: '2027-01-18', diasEfectivos: 45 });
    expect(r.faltan).toEqual(['Fecha de fin', 'Mínimo de agricultura familiar (%)']);
  });

  it('sólo acepta opciones conocidas y descarta campos que no existen', () => {
    const r = validarLlenado(FORMULARIOS_IA.escuela, { renglon: '099', nombre: 'EORM Aldea X', otro: 'x' });
    expect(r.campos).toEqual({ nombre: 'EORM Aldea X' });
    expect(r.faltan).toContain('Renglón');
  });

  it('no ofrece formularios con datos personales', () => {
    for (const clave of ['persona', 'usuario', 'proveedor', 'compra', 'constructor', '__proto__']) {
      expect(formularioIa(clave)).toBeNull();
    }
  });
});
