import { describe, expect, it } from 'vitest';
import { armarRecordatorios, cuando, hoyGuatemala, sumarDias, type DatosAvisos } from './avisos.js';
import { claveCorrecta } from './notificaciones.controller.js';
import { resumenAsunto, resumenTexto } from './notificaciones.service.js';

const HOY = '2026-12-14';
const base = (): DatosAvisos => ({ hoy: HOY, planes: [], compras: [], asignaciones: [] });

describe('fechas', () => {
  it('usa la fecha de Guatemala aunque en UTC ya sea otro día', () => {
    expect(hoyGuatemala(new Date('2026-12-15T03:00:00Z'))).toBe('2026-12-14');
    expect(hoyGuatemala(new Date('2026-12-15T07:00:00Z'))).toBe('2026-12-15');
  });

  it('suma días y cruza de mes', () => {
    expect(sumarDias('2026-12-30', 3)).toBe('2027-01-02');
  });

  it('dice hoy, mañana o la fecha', () => {
    expect(cuando('2026-12-14', HOY)).toBe('hoy');
    expect(cuando('2026-12-15', HOY)).toBe('mañana');
    expect(cuando('2026-12-16', HOY)).toBe('el 16 de diciembre');
  });
});

describe('armarRecordatorios', () => {
  it('avisa las compras del plan de hoy a dos días, agrupadas por fecha', () => {
    const datos = base();
    datos.planes.push({
      id: 'p1', escuelaId: 'e1', escuela: 'EORM Xecanchavox',
      compras: [
        { fecha: '2026-12-15', alimento: 'Arroz' },
        { fecha: '2026-12-15', alimento: 'Frijol' },
        { fecha: '2026-12-13', alimento: 'Ya pasó' },
        { fecha: '2026-12-17', alimento: 'Muy lejos' },
        { fecha: null, alimento: 'Sin fecha' },
      ],
    });
    const avisos = armarRecordatorios(datos);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({ clave: 'compra:p1:2026-12-15', tipo: 'compra_proxima', destino: 'opf' });
    expect(avisos[0].mensaje).toBe('Según el plan, mañana toca comprar: Arroz, Frijol.');
  });

  it('acorta la lista de alimentos', () => {
    const datos = base();
    datos.planes.push({
      id: 'p1', escuelaId: 'e1', escuela: 'E',
      compras: ['A', 'B', 'C', 'D', 'E'].map(alimento => ({ fecha: HOY, alimento })),
    });
    expect(armarRecordatorios(datos)[0].mensaje).toContain('A, B, C y 2 más');
  });

  it('pide la recepción a la OPF y la verificación a los revisores, sin quien registró', () => {
    const datos = base();
    const compra = { escuelaId: 'e1', escuela: 'E', fecha: '2026-12-10', totalQ: 1250.5, registradoPorId: 'u1' };
    datos.compras.push(
      { ...compra, id: 'c1', recibida: false, facturaAdjunta: true },
      { ...compra, id: 'c2', recibida: true, facturaAdjunta: true },
      { ...compra, id: 'c3', recibida: true, facturaAdjunta: false },
    );
    const avisos = armarRecordatorios(datos);
    expect(avisos.map(a => a.clave)).toEqual(['recepcion:c1', 'verificar:c2']);
    expect(avisos[0].destino).toBe('opf');
    expect(avisos[0].mensaje).toContain('Q1,250.50');
    expect(avisos[1]).toMatchObject({ destino: 'revisores', excluirUsuarioId: 'u1' });
  });

  it('avisa el plan sin confirmar una semana antes y el cierre cinco días antes', () => {
    const datos = base();
    datos.asignaciones.push(
      { id: 'a1', escuelaId: 'e1', escuela: 'E', inicio: '2026-12-21', fin: '2027-01-30', planConfirmado: false },
      { id: 'a2', escuelaId: 'e1', escuela: 'E', inicio: '2026-12-22', fin: '2027-01-30', planConfirmado: false },
      { id: 'a3', escuelaId: 'e2', escuela: 'F', inicio: '2026-11-01', fin: '2026-12-19', planConfirmado: true },
      { id: 'a4', escuelaId: 'e2', escuela: 'F', inicio: '2026-11-01', fin: '2026-12-20', planConfirmado: true },
      { id: 'a5', escuelaId: 'e3', escuela: 'G', inicio: '2026-11-01', fin: '2026-12-13', planConfirmado: false },
    );
    const claves = armarRecordatorios(datos).map(a => a.clave);
    expect(claves).toEqual(['plan:a1', 'cierre:a3']);
  });

  it('dice que el periodo ya empezó si el plan sigue sin confirmar', () => {
    const datos = base();
    datos.asignaciones.push({ id: 'a1', escuelaId: 'e1', escuela: 'E', inicio: '2026-12-01', fin: '2027-01-30', planConfirmado: false });
    expect(armarRecordatorios(datos)[0].mensaje).toContain('empezó el 1 de diciembre');
  });
});

describe('clave de la tarea diaria', () => {
  it('acepta solo la clave exacta', () => {
    const clave = 'x'.repeat(40);
    expect(claveCorrecta(clave, clave)).toBe(true);
    expect(claveCorrecta(`${clave}y`, clave)).toBe(false);
    expect(claveCorrecta(undefined, clave)).toBe(false);
    expect(claveCorrecta('', clave)).toBe(false);
  });
});

describe('correo diario', () => {
  it('arma el asunto y el texto con cada aviso', () => {
    expect(resumenAsunto(1)).toBe('SIPAE: tienes 1 aviso pendiente');
    expect(resumenAsunto(3)).toBe('SIPAE: tienes 3 avisos pendientes');
    const texto = resumenTexto('Ana López', [{ titulo: 'Compra para mañana en E', mensaje: 'Toca comprar arroz.' }], 'https://sipae.example');
    expect(texto).toContain('Hola, Ana López:');
    expect(texto).toContain('- Compra para mañana en E. Toca comprar arroz.');
    expect(texto).toContain('https://sipae.example/notificaciones');
  });
});
