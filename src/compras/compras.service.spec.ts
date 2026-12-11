import { describe, expect, it, vi } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ComprasService } from './compras.service.js';
import { EstadoPlan } from './plan-compra.entity.js';
import { EstadoCompra } from './compra-realizada.entity.js';

const repo = (extra: Record<string, unknown> = {}) => ({
  find: vi.fn().mockResolvedValue([]), findOne: vi.fn().mockResolvedValue(null),
  exists: vi.fn().mockResolvedValue(true), count: vi.fn().mockResolvedValue(1),
  update: vi.fn(), save: vi.fn(x => ({ id: 'c1', ...x })), create: vi.fn(x => x), ...extra,
});
const sumaRepo = (comprometido: number) => ({
  createQueryBuilder: () => {
    const qb: any = {};
    for (const m of ['innerJoin', 'select', 'where', 'andWhere']) qb[m] = () => qb;
    qb.getRawOne = async () => ({ total: String(comprometido) });
    return qb;
  },
});

const plan = (estado = EstadoPlan.APROBADO) => ({ id: 'p', estado, escuela: { id: 'e', nombre: 'EORM' }, asignacion: { id: 'as', montoTotalQ: 500 } });
const opf = { sub: 'u1', rol: 'secretaria_opf' };
const director = { sub: 'u2', rol: 'director' };
const dto = (extra: Record<string, unknown> = {}) => ({
  planId: 'p', fechaCompra: '2026-12-01', numeroFactura: 'A-1',
  items: [{ alimentoId: 'a1', cantidadComprada: 10, unidad: 'lb', precioUnitarioQ: 4.5 }], ...extra,
});

function servicio(opciones: { plan?: any; compra?: any; asignado?: boolean; comprometido?: number; proveedor?: any } = {}) {
  const compraRepo = repo({ ...sumaRepo(opciones.comprometido ?? 0), findOne: vi.fn().mockResolvedValue(opciones.compra ?? null) });
  const planRepo = repo({ findOne: vi.fn().mockResolvedValue(opciones.plan ?? plan()) });
  const provRepo = repo({ findOne: vi.fn().mockResolvedValue(opciones.proveedor ?? null) });
  const usuarioEscuela = repo({ exists: vi.fn().mockResolvedValue(opciones.asignado ?? true) });
  const manager = { update: vi.fn().mockResolvedValue({ affected: 1 }), findOne: vi.fn().mockResolvedValue({ id: 'inv' }), save: vi.fn(x => x), create: vi.fn((_e, x) => x) };
  const dataSource = { transaction: vi.fn(async (fn: any) => fn(manager)) };
  const avisos = { avisar: vi.fn() };
  const svc = new ComprasService(repo() as any, provRepo as any, planRepo as any, compraRepo as any, usuarioEscuela as any, repo() as any, dataSource as any, avisos as any);
  return { svc, compraRepo, manager, avisos };
}

describe('registrar compra', () => {
  it('no deja registrar en una escuela que no es la tuya', async () => {
    const { svc } = servicio({ asignado: false });
    await expect(svc.registrarCompra(dto() as any, opf)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('pide un plan confirmado', async () => {
    const { svc } = servicio({ plan: plan(EstadoPlan.BORRADOR) });
    await expect(svc.registrarCompra(dto() as any, opf)).rejects.toThrow('Confirma el plan');
  });

  it('calcula el total en el servidor y no pasa del monto asignado', async () => {
    const { svc } = servicio({ comprometido: 480 });
    await expect(svc.registrarCompra(dto({ totalGastadoQ: 1 }) as any, opf)).rejects.toThrow('Q525.00');
  });

  it('rechaza un proveedor de otra escuela y alimentos repetidos', async () => {
    const { svc } = servicio({ proveedor: { id: 'pr', escuela: { id: 'otra' } } });
    await expect(svc.registrarCompra(dto({ proveedorId: 'pr' }) as any, opf)).rejects.toThrow('no es de esta escuela');
    const repetido = servicio();
    const items = [dto().items[0], dto().items[0]];
    await expect(repetido.svc.registrarCompra(dto({ items }) as any, opf)).rejects.toThrow('dos veces');
  });

  it('guarda el total de los renglones', async () => {
    const { svc, compraRepo } = servicio({ compra: { id: 'c1', plan: plan(), items: [] } });
    await svc.registrarCompra(dto({ totalGastadoQ: 999 }) as any, opf);
    expect(compraRepo.save.mock.calls[0][0].totalGastadoQ).toBe(45);
  });
});

describe('verificar compra', () => {
  const lista = (extra: Record<string, unknown> = {}) => ({
    id: 'c1', estado: EstadoCompra.REGISTRADA, plan: plan(), usuario: { id: 'u1' },
    numeroFactura: 'A-1', facturaTamanoBytes: 2000, proveedor: { nit: '1234567' }, fechaCompra: '2026-12-01',
    recibidoEn: new Date(), recepcionConforme: true, totalGastadoQ: 45,
    items: [{ cantidadComprada: 10, precioUnitarioQ: 4.5, unidad: 'lb', alimento: { id: 'a1', nombre: 'Arroz', unidadInventario: 'lb' } }],
    ...extra,
  });

  it('nadie verifica su propia compra', async () => {
    const { svc } = servicio({ compra: lista({ usuario: { id: 'u2' } }) });
    await expect(svc.verificarCompra('c1', director)).rejects.toThrow('Otra persona');
  });

  it('pide factura, NIT y recepción conforme', async () => {
    const { svc } = servicio({ compra: lista({ facturaTamanoBytes: null, proveedor: { nit: null }, recepcionConforme: false }) });
    await expect(svc.verificarCompra('c1', director)).rejects.toThrow('el archivo de la factura, el NIT del proveedor, una recepción conforme');
  });

  it('suma al inventario lo que se puede convertir y avisa lo demás', async () => {
    const items = [...lista().items, { cantidadComprada: 3, precioUnitarioQ: 0, unidad: 'litros', alimento: { id: 'a2', nombre: 'Aceite', unidadInventario: 'lb' } }];
    const { svc, manager } = servicio({ compra: lista({ items }) });
    const r = await svc.verificarCompra('c1', director);
    expect(manager.save).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'ingreso', cantidad: 10 }));
    expect(r.data.sinInventario).toEqual(['Aceite (litros → lb)']);
  });

  it('el rechazo necesita otra persona', async () => {
    const { svc } = servicio({ compra: lista() });
    await expect(svc.rechazarCompra('c1', { motivo: 'No coincide' }, opf)).rejects.toThrow('Otra persona');
  });

  it('avisa a quien registró cuando la compra se rechaza', async () => {
    const { svc, avisos } = servicio({ compra: lista() });
    await svc.rechazarCompra('c1', { motivo: 'Falta el sello' }, director);
    expect(avisos.avisar).toHaveBeenCalledWith('u1', expect.objectContaining({
      tipo: 'compra_rechazada', clave: 'rechazada:c1',
    }));
    expect(avisos.avisar.mock.calls[0][1].mensaje).toContain('Motivo: Falta el sello');
  });
});

describe('recepción', () => {
  it('pide observaciones cuando no llegó bien', async () => {
    const { svc } = servicio({ compra: { id: 'c1', estado: EstadoCompra.REGISTRADA, plan: plan() } });
    await expect(svc.registrarRecepcion('c1', { conforme: false }, opf)).rejects.toBeInstanceOf(BadRequestException);
  });
});
