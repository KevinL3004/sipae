import {
  Injectable, NotFoundException, ConflictException, BadRequestException
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PersonasService } from '../personas/personas.service.js';
import { CreatePersonaDto } from '../personas/dto/persona.dto.js';
import * as bcrypt from 'bcrypt';
import { Usuario } from './usuario.entity.js';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(Usuario)
    private readonly repo: Repository<Usuario>,
    private readonly personas: PersonasService,
  ) { }

  async findByUsername(username: string): Promise<Usuario | null> {
    return this.repo.findOne({ where: { username, activo: true } });
  }

  // Solo para autenticación: incluye los hashes que normalmente no se seleccionan.
  async findConSecretos(
    where: { id?: string; username?: string },
    conReset = false,
  ): Promise<Usuario | null> {
    const campos = ['u.passwordHash', 'u.refreshTokenHash'];
    if (conReset) campos.push('u.resetTokenHash', 'u.resetTokenExpira');
    const qb = this.repo.createQueryBuilder('u')
      .leftJoinAndSelect('u.persona', 'p')
      .addSelect(campos);
    if (where.id) qb.where('u.id = :id', { id: where.id });
    else if (where.username) qb.where('u.username = :username', { username: where.username });
    else return null;
    return qb.getOne();
  }

  async findById(id: string): Promise<Usuario> {
    const u = await this.repo.findOne({ where: { id } });
    if (!u) throw new NotFoundException('Usuario no encontrado');
    return u;
  }

  async findAll(personaId?: string): Promise<Usuario[]> {
    return this.repo.find({
      where: personaId ? { personaId } : undefined,
      order: { persona: { apellidos: 'ASC', nombres: 'ASC' }, username: 'ASC' },
    });
  }

  /** Crea el usuario para una persona existente (personaId) o crea la persona en el mismo paso. */
  async crear(data: {
    username: string;
    password: string;
    correo?: string;
    rol: any;
    personaId?: string;
    persona?: CreatePersonaDto;
  }): Promise<Usuario> {
    if (!!data.personaId === !!data.persona) {
      throw new BadRequestException('Indica una persona existente o los datos de una nueva, no ambos');
    }
    const existe = await this.repo.findOne({ where: { username: data.username } });
    if (existe) throw new ConflictException('El nombre de usuario ya existe');
    if (data.correo) {
      const correoUsado = await this.repo.findOne({ where: { correo: data.correo.toLowerCase() } });
      if (correoUsado) throw new ConflictException('El correo ya está en uso por otro usuario');
    }

    const personaId = data.personaId
      ? (await this.personas.findById(data.personaId)).id
      : (await this.personas.crear(data.persona!)).id;

    const hash = await bcrypt.hash(data.password, 10);
    const usuario = this.repo.create({
      username: data.username,
      passwordHash: hash,
      personaId,
      correo: data.correo?.toLowerCase() ?? null,
      rol: data.rol,
    });
    const guardado = await this.repo.save(usuario);
    return this.findById(guardado.id);
  }

  async actualizarRefreshToken(id: string, hash: string | null): Promise<void> {
    await this.repo.update(id, {
      refreshTokenHash: hash,
    } as any);
  }

  async actualizarUltimoAcceso(id: string): Promise<void> {
    await this.repo.update(id, { ultimoAcceso: new Date() } as Partial<Usuario>);
  }

  async guardarResetToken(id: string, token: string): Promise<void> {
    const hash = await bcrypt.hash(token, 10);
    const expira = new Date(Date.now() + 1000 * 60 * 30); // 30 minutos
    await this.repo.update(id, {
      resetTokenHash: hash,
      resetTokenExpira: expira,
    } as Partial<Usuario>);
  }

  async validarResetToken(username: string, token: string): Promise<Usuario | null> {
    const usuario = await this.findConSecretos({ username }, true);
    if (!usuario?.resetTokenHash || !usuario.resetTokenExpira) return null;
    if (usuario.resetTokenExpira < new Date()) return null;
    const ok = await bcrypt.compare(token, usuario.resetTokenHash);
    return ok ? usuario : null;
  }

  async resetearPassword(id: string, newPassword: string): Promise<void> {
    const hash = await bcrypt.hash(newPassword, 10);
    await this.repo.update(id, {
      passwordHash: hash,
      resetTokenHash: null as any,
      resetTokenExpira: null as any,
      refreshTokenHash: null as any, // cierra las sesiones abiertas
    } as Partial<Usuario>);
  }

  async cambiarPassword(id: string, newPassword: string): Promise<void> {
    const hash = await bcrypt.hash(newPassword, 10);
    await this.repo.update(id, { passwordHash: hash });
  }

  async desactivar(id: string): Promise<void> {
    await this.repo.update(id, { activo: false });
  }

  // La persona de un usuario no cambia. Sus datos se editan en /personas.
  async actualizar(id: string, data: {
    correo?: string; rol?: any; activo?: boolean; password?: string;
  }): Promise<Usuario> {
    await this.findById(id);
    const cambios: Partial<Usuario> = {};
    if (data.correo !== undefined) cambios.correo = data.correo.toLowerCase() || null;
    if (data.rol !== undefined) cambios.rol = data.rol;
    if (data.activo !== undefined) cambios.activo = data.activo;
    if (data.password) {
      cambios.passwordHash = await bcrypt.hash(data.password, 10);
      cambios.refreshTokenHash = null as any; // cierra sus sesiones
    }
    if (Object.keys(cambios).length) await this.repo.update(id, cambios);
    return this.findById(id);
  }
}