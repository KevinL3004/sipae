import { ForbiddenException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import type { UsuarioEscuela } from './usuario-escuela.entity.js';

export interface UsuarioToken { sub: string; rol: string }

// La técnico ve todas las escuelas; los demás, solo las que tienen asignadas y activas.
export async function asegurarAccesoEscuela(
  repo: Repository<UsuarioEscuela>, escuelaId: string | null | undefined, usuario: UsuarioToken,
): Promise<void> {
  if (usuario.rol === 'tecnico_mineduc') return;
  const asignado = escuelaId
    ? await repo.exists({ where: { escuela: { id: escuelaId }, usuario: { id: usuario.sub }, activo: true } })
    : false;
  if (!asignado) throw new ForbiddenException('No tienes acceso a esta escuela');
}
