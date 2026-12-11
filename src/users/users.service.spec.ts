import { describe, it, expect, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { UsersService } from './users.service.js';
import { nombreDe } from '../personas/persona.entity.js';

function servicio() {
  const repo = { findOne: vi.fn().mockResolvedValue(null), create: vi.fn(x => x), save: vi.fn(x => ({ ...x, id: 'u1' })) };
  const personas = { findById: vi.fn().mockResolvedValue({ id: 'p1' }), crear: vi.fn().mockResolvedValue({ id: 'p2' }) };
  return { svc: new UsersService(repo as any, personas as any), repo, personas };
}

const base = { username: 'opf.ana', password: 'Segura12345', rol: 'secretaria_opf' };

describe('UsersService.crear', () => {
  it('pide persona existente o nueva, no ambas ni ninguna', async () => {
    const { svc } = servicio();
    await expect(svc.crear({ ...base })).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.crear({ ...base, personaId: 'p1', persona: { nombres: 'Ana' } }))
      .rejects.toBeInstanceOf(BadRequestException);
  });

  it('crea la persona nueva y le asigna el usuario', async () => {
    const { svc, repo, personas } = servicio();
    repo.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'u1' });
    await svc.crear({ ...base, persona: { nombres: 'Ana' } });
    expect(personas.crear).toHaveBeenCalledWith({ nombres: 'Ana' });
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ personaId: 'p2' }));
  });
});

describe('nombreDe', () => {
  it('une nombres y apellidos sin espacios de más', () => {
    expect(nombreDe({ nombres: 'Ana', apellidos: '' })).toBe('Ana');
    expect(nombreDe({ nombres: 'Ana', apellidos: 'López' })).toBe('Ana López');
  });
});
