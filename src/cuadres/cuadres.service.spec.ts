import { describe, expect, it, vi } from 'vitest';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { CuadresService } from './cuadres.service.js';
import { EstadoCuadre } from './cuadre.entity.js';
import type { DatosCuadre } from './cuadre-calculo.js';

const repo = (extra: Record<string, unknown> = {}) => ({
  find: vi.fn().mockResolvedValue([]), findOne: vi.fn().mockResolvedValue(null),
  exists: vi.fn().mockResolvedValue(true), update: vi.fn(), save: vi.fn(x => x), create: vi.fn(x => x), ...extra,
});

const datos = (estadoCompra: 'verificada' | 'registrada' = 'verificada'): DatosCuadre => ({
  escuela: { nombre: 'EORM', codigoMineduc: '08', municipio: 'M', departamento: 'D', matriculaActual: 10 },
  asignacion: { montoTotalQ: 1000, periodoInicio: '2026-12-01', periodoFin: '2026-12-05', inscritos: 10, diasEfectivos: 5 },
  compras: [{
    id: 'c', fecha: '2026-12-02', estado: estadoCompra, totalQ: 100, numeroFactura: 'F', autorizacionFel: null,
    facturaAdjunta: true, recibida: true, proveedor: null, items: [],
  }],
  plan: [], inventario: [], minimoAgriculturaFamiliar: 50, hoy: '2026-12-12', generadoEn: '2026-12-12T00:00:00Z',
});

const director = { sub: 'd', rol: 'director' };
const tecnico = { sub: 't', rol: 'tecnico_mineduc' };

function servicio(opciones: { estado?: EstadoCuadre; asignado?: boolean; afectadas?: number; compra?: 'verificada' | 'registrada' } = {}) {
  const cuadre = {
    id: 'cu', estado: opciones.estado ?? EstadoCuadre.BORRADOR, escuela: { id: 'e', nombre: 'EORM' },
    asignacion: { id: 'as' }, periodoInicio: '2026-12-01', periodoFin: '2026-12-05', historial: [],
  };
  const qb: any = {};
  for (const m of ['update', 'set', 'setParameter', 'where']) qb[m] = vi.fn(() => qb);
  qb.execute = vi.fn().mockResolvedValue({ affected: opciones.afectadas ?? 1 });
  const manager = { createQueryBuilder: () => qb, update: vi.fn() };
  const dataSource = { transaction: vi.fn(async (fn: any) => fn(manager)) };
  const avisos = { avisarEscuela: vi.fn().mockResolvedValue([]) };
  const correo = { enviar: vi.fn().mockResolvedValue(false), configurado: false };
  const svc = new CuadresService(
    repo({ findOne: vi.fn().mockResolvedValue(cuadre) }) as any, repo() as any, repo() as any, repo() as any,
    repo() as any, repo() as any, repo({ exists: vi.fn().mockResolvedValue(opciones.asignado ?? true) }) as any,
    repo({ findOne: vi.fn().mockResolvedValue({ nombreCompleto: 'Dir Prueba' }) }) as any,
    dataSource as any, avisos as any, correo as any, { get: vi.fn() } as any,
  );
  vi.spyOn(svc, 'recolectar').mockResolvedValue(datos(opciones.compra));
  vi.spyOn(svc, 'detalle').mockResolvedValue({} as any);
  vi.spyOn(svc as any, 'enviarATecnicos').mockResolvedValue(0);
  return { svc, qb, manager, avisos };
}

describe('cerrar el cuadre', () => {
  it('no deja cerrar el cuadre de otra escuela', async () => {
    const { svc } = servicio({ asignado: false });
    await expect(svc.cerrar('cu', director)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('no cierra con compras por verificar', async () => {
    const { svc, qb } = servicio({ compra: 'registrada' });
    await expect(svc.cerrar('cu', director)).rejects.toThrow('por verificar');
    expect(qb.execute).not.toHaveBeenCalled();
  });

  it('no cierra dos veces', async () => {
    const { svc } = servicio({ estado: EstadoCuadre.ENVIADA });
    await expect(svc.cerrar('cu', director)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('cierra el periodo, guarda el detalle y avisa a los revisores', async () => {
    const { svc, qb, manager, avisos } = servicio();
    const r = await svc.cerrar('cu', director);
    expect(qb.set).toHaveBeenCalledWith(expect.objectContaining({ estado: EstadoCuadre.ENVIADA, totalGastadoQ: 100, cerradoPor: 'd' }));
    expect(manager.update).toHaveBeenCalledWith(expect.anything(), { id: 'as' }, { estado: 'cerrada' });
    expect(avisos.avisarEscuela).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'cuadre_enviado', destino: 'revisores' }), 'd');
    expect(r.mensaje).toContain('el correo no salió');
  });

  it('avisa si otro lo cambió al mismo tiempo', async () => {
    const { svc } = servicio({ afectadas: 0 });
    await expect(svc.cerrar('cu', director)).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('revisión de la técnico', () => {
  it('solo aprueba u observa un cuadre enviado', async () => {
    await expect(servicio().svc.aprobar('cu', tecnico)).rejects.toThrow('enviado');
    await expect(servicio({ estado: EstadoCuadre.APROBADA }).svc.observar('cu', 'Falta factura', tecnico)).rejects.toThrow('enviado');
  });

  it('aprobar deja el periodo auditado', async () => {
    const { svc, manager, avisos } = servicio({ estado: EstadoCuadre.ENVIADA });
    await svc.aprobar('cu', tecnico);
    expect(manager.update).toHaveBeenCalledWith(expect.anything(), { id: 'as' }, { estado: 'auditada' });
    expect(avisos.avisarEscuela).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'cuadre_aprobado', destino: 'opf' }));
  });

  it('observar abre otra vez el periodo y guarda las observaciones', async () => {
    const { svc, qb, manager } = servicio({ estado: EstadoCuadre.ENVIADA });
    await svc.observar('cu', '  Falta la factura del arroz ', tecnico);
    expect(qb.set).toHaveBeenCalledWith(expect.objectContaining({ estado: EstadoCuadre.OBSERVADA, observaciones: 'Falta la factura del arroz' }));
    expect(manager.update).toHaveBeenCalledWith(expect.anything(), { id: 'as' }, { estado: 'activa' });
  });
});
