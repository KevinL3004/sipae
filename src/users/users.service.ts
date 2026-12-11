import {
  Injectable, NotFoundException, ConflictException
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { Usuario } from './usuario.entity.js';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(Usuario)
    private readonly repo: Repository<Usuario>,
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
    const qb = this.repo.createQueryBuilder('u').addSelect(campos);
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

  async findAll(): Promise<Partial<Usuario>[]> {
    return this.repo.find({
      select: {
        id: true,
        username: true,
        nombreCompleto: true,
        correo: true,
        rol: true,
        activo: true,
        ultimoAcceso: true,
        creadoEn: true,
      },
      order: { nombreCompleto: 'ASC' },
    });
  }

  async crear(data: {
    username: string;
    password: string;
    nombreCompleto: string;
    correo?: string;
    rol: any;
  }): Promise<Usuario> {
    const existe = await this.repo.findOne({ where: { username: data.username } });
    if (existe) throw new ConflictException('El nombre de usuario ya existe');

    const hash = await bcrypt.hash(data.password, 10);
    const usuario = this.repo.create({
      username: data.username,
      passwordHash: hash,
      nombreCompleto: data.nombreCompleto,
      correo: data.correo,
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

  async actualizar(id: string, data: any): Promise<Partial<Usuario>> {
    const usuario = await this.findById(id);
    if (data.password) {
      data.passwordHash = await bcrypt.hash(data.password, 10);
      delete data.password;
    }
    Object.assign(usuario, data);
    await this.repo.save(usuario);
    return this.findById(id);
  }
}