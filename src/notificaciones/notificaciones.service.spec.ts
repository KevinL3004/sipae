import { describe, expect, it, vi } from 'vitest';
import { NotificacionesService } from './notificaciones.service.js';
import type { Aviso } from './avisos.js';

function servicio(filasEscuela: { escuela: string; usuario: string; rol: string }[], existentes: Record<string, unknown>[] = []) {
  const insert = vi.fn().mockReturnValue({ orIgnore: () => ({ execute: vi.fn().mockResolvedValue({}) }) });
  const repo = {
    find: vi.fn().mockResolvedValue(existentes),
    update: vi.fn().mockResolvedValue({ affected: 1 }),
    createQueryBuilder: () => ({ insert: () => ({ into: () => ({ values: insert }) }) }),
  };
  const usuarios = { find: vi.fn().mockResolvedValue([{ id: 'tec' }]) };
  const usuarioEscuela = {
    find: vi.fn().mockResolvedValue(filasEscuela.map(f => ({
      escuela: { id: f.escuela }, usuario: { id: f.usuario, rol: f.rol },
    }))),
  };
  const svc = new NotificacionesService(
    repo as any, usuarios as any, usuarioEscuela as any, {} as any, {} as any, {} as any, {} as any, {} as any,
  );
  return { svc, repo, insert };
}

const aviso = (extra: Partial<Aviso>): Aviso => ({
  clave: 'k', tipo: 'recepcion_pendiente', escuelaId: 'e1', destino: 'opf',
  titulo: 't', mensaje: 'm', enlace: '/compras', ...extra,
});

describe('NotificacionesService', () => {
  const gente = [
    { escuela: 'e1', usuario: 'dir', rol: 'director' },
    { escuela: 'e1', usuario: 'sec', rol: 'secretaria_opf' },
    { escuela: 'e1', usuario: 'sup', rol: 'supervisor' },
    { escuela: 'e2', usuario: 'otra', rol: 'secretaria_opf' },
  ];

  it('manda a la OPF de la escuela y no al supervisor ni a otras escuelas', async () => {
    const { svc } = servicio(gente);
    const d = await svc.resolverDestinatarios([aviso({})], null);
    expect(d.map(x => x.usuarioId).sort()).toEqual(['dir', 'sec']);
  });

  it('manda la verificación al director y a la técnico, menos a quien registró', async () => {
    const { svc } = servicio(gente);
    const d = await svc.resolverDestinatarios([aviso({ destino: 'revisores', excluirUsuarioId: 'dir' })], null);
    expect(d.map(x => x.usuarioId)).toEqual(['tec']);
  });

  it('guarda lo nuevo y cierra lo que ya no aplica', async () => {
    const existentes = [
      { id: 'n1', usuarioId: 'sec', clave: 'recepcion:c1', titulo: 't', mensaje: 'm', resueltaEn: null },
      { id: 'n2', usuarioId: 'sec', clave: 'recepcion:c9', titulo: 't', mensaje: 'm', resueltaEn: null },
    ];
    const { svc, repo, insert } = servicio(gente, existentes);
    const r = await svc.sincronizar([
      { usuarioId: 'sec', aviso: aviso({ clave: 'recepcion:c1' }) },
      { usuarioId: 'sec', aviso: aviso({ clave: 'recepcion:c2' }) },
    ], 'sec');
    expect(r).toEqual({ nuevos: 1, resueltos: 1 });
    expect(insert.mock.calls[0][0]).toEqual([expect.objectContaining({ usuarioId: 'sec', clave: 'recepcion:c2' })]);
    expect(repo.update).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ resueltaEn: expect.any(Date) }));
  });

  it('vuelve a abrir un recordatorio que había quedado resuelto', async () => {
    const existentes = [{ id: 'n1', usuarioId: 'sec', clave: 'recepcion:c1', titulo: 't', mensaje: 'm', resueltaEn: new Date() }];
    const { svc, repo } = servicio(gente, existentes);
    const r = await svc.sincronizar([{ usuarioId: 'sec', aviso: aviso({ clave: 'recepcion:c1' }) }], 'sec');
    expect(r).toEqual({ nuevos: 1, resueltos: 0 });
    expect(repo.update).toHaveBeenCalledWith('n1', expect.objectContaining({ resueltaEn: null, leidaEn: null }));
  });
});
