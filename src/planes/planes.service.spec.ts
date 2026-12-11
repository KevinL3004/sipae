import { describe, expect, it, vi } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PlanesService } from './planes.service.js';
import { EstadoPlan } from '../compras/plan-compra.entity.js';

const repo = (extra: Record<string, unknown> = {}) => ({
  find: vi.fn().mockResolvedValue([]), findOne: vi.fn().mockResolvedValue(null),
  exists: vi.fn().mockResolvedValue(false), update: vi.fn(), ...extra,
});

function servicio(plan: any, asignacion: any, asignado = true) {
  const planRepo = repo({ findOne: vi.fn().mockResolvedValue(plan) });
  const asignacionRepo = repo({ findOne: vi.fn().mockResolvedValue(asignacion) });
  const usuarioEscuelaRepo = repo({ exists: vi.fn().mockResolvedValue(asignado) });
  const svc = new PlanesService(
    planRepo as any, repo() as any, repo() as any, asignacionRepo as any, repo() as any,
    repo() as any, repo() as any, repo() as any, repo() as any, usuarioEscuelaRepo as any, {} as any,
  );
  vi.spyOn(svc, 'detalle').mockResolvedValue({} as any);
  return { svc, planRepo };
}

const item = (precio: number | null) => ({ id: 'i', alimento: { id: 'a' }, cantidadAComprar: 10, precioUnitarioQ: precio });
const plan = (items: any[], estado = EstadoPlan.BORRADOR) => ({ id: 'p', estado, escuela: { id: 'e' }, asignacion: { id: 'as' }, items });
const asignacion = { id: 'as', montoTotalQ: 100, periodoInicio: '2027-01-18', periodoFin: '2027-02-19' };
const opf = { sub: 'u', rol: 'secretaria_opf' };

describe('PlanesService', () => {
  it('no deja a la OPF ver planes de otra escuela', async () => {
    const { svc } = servicio(plan([]), asignacion, false);
    await expect(svc.confirmar('p', opf)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('pide precio en todos los productos antes de confirmar', async () => {
    const { svc } = servicio(plan([item(5), item(null)]), asignacion);
    await expect(svc.confirmar('p', opf)).rejects.toThrow('Faltan precios en 1 producto');
  });

  it('no confirma un plan que se pasa del monto asignado', async () => {
    const { svc } = servicio(plan([item(11)]), asignacion);
    await expect(svc.confirmar('p', opf)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('confirma cuando todo tiene precio y cabe en el monto', async () => {
    const { svc, planRepo } = servicio(plan([item(9.5)]), asignacion);
    await svc.confirmar('p', opf);
    expect(planRepo.update).toHaveBeenCalledWith('p', { estado: EstadoPlan.APROBADO, costoEstimadoQ: 95 });
  });

  it('no edita un plan ya confirmado', async () => {
    const { svc } = servicio(plan([item(5)], EstadoPlan.APROBADO), asignacion);
    await expect(svc.actualizarItem('p', 'i', { precioUnitarioQ: 6 }, opf)).rejects.toThrow('ya está confirmado');
  });
});
