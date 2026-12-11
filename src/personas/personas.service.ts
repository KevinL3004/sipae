import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Repository } from 'typeorm';
import { Persona } from './persona.entity.js';
import { CreatePersonaDto, UpdatePersonaDto } from './dto/persona.dto.js';

@Injectable()
export class PersonasService {
  constructor(
    @InjectRepository(Persona)
    private readonly repo: Repository<Persona>,
  ) { }

  /** Lista de personas; `q` busca en nombres, apellidos y correo. */
  findAll(q?: string): Promise<Persona[]> {
    const texto = q?.trim();
    const where = texto
      ? [
        { nombres: ILike(`%${texto}%`) },
        { apellidos: ILike(`%${texto}%`) },
        { correo: ILike(`%${texto}%`) },
      ]
      : undefined;
    return this.repo.find({ where, order: { apellidos: 'ASC', nombres: 'ASC' }, take: 200 });
  }

  /** Persona con sus usuarios (sin datos sensibles: los hashes no se seleccionan). */
  async findById(id: string): Promise<Persona> {
    const p = await this.repo.findOne({ where: { id }, relations: { usuarios: true } });
    if (!p) throw new NotFoundException('Persona no encontrada');
    return p;
  }

  async crear(dto: CreatePersonaDto): Promise<Persona> {
    const p = this.repo.create({
      nombres: dto.nombres.trim(),
      apellidos: dto.apellidos?.trim() ?? '',
      telefono: dto.telefono?.trim() || null,
      correo: dto.correo?.trim().toLowerCase() || null,
    });
    return this.repo.save(p);
  }

  async actualizar(id: string, dto: UpdatePersonaDto): Promise<Persona> {
    const p = await this.repo.findOne({ where: { id } });
    if (!p) throw new NotFoundException('Persona no encontrada');
    if (dto.nombres !== undefined) p.nombres = dto.nombres.trim();
    if (dto.apellidos !== undefined) p.apellidos = dto.apellidos.trim();
    if (dto.telefono !== undefined) p.telefono = dto.telefono.trim() || null;
    if (dto.correo !== undefined) p.correo = dto.correo.trim().toLowerCase() || null;
    if (dto.activo !== undefined) p.activo = dto.activo;
    await this.repo.save(p);
    return this.findById(id);
  }

  /** ¿Alguno de sus usuarios es técnico? Solo el técnico puede editar a esa persona. */
  async tieneUsuarioTecnico(id: string): Promise<boolean> {
    const p = await this.findById(id);
    return (p.usuarios ?? []).some(u => u.rol === 'tecnico_mineduc');
  }
}
