import {
  Injectable, UnauthorizedException,
  ForbiddenException, BadRequestException
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../users/users.service.js';
import { CorreoService } from '../correo/correo.service.js';
import { origenesPermitidos } from '../config/env.js';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { LoginDto } from './dto/login.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly correo: CorreoService,
  ) {}

  // ── Login ────────────────────────────────────────────────
  async login(dto: LoginDto) {
    const usuario = await this.usersService.findConSecretos({ username: dto.username });
    if (!usuario || !usuario.activo) throw new UnauthorizedException('Credenciales incorrectas');

    const passOk = await bcrypt.compare(dto.password, usuario.passwordHash);
    if (!passOk) throw new UnauthorizedException('Credenciales incorrectas');

    await this.usersService.actualizarUltimoAcceso(usuario.id);
    const tokens = await this._generarTokens(usuario.id, usuario.username, usuario.rol);

    const refreshHash = await bcrypt.hash(tokens.refresh_token, 10);
    await this.usersService.actualizarRefreshToken(usuario.id, refreshHash);

    return {
      ok: true,
      mensaje: `Bienvenido, ${usuario.nombreCompleto}`,
      data: {
        ...tokens,
        usuario: {
          id:             usuario.id,
          username:       usuario.username,
          nombreCompleto: usuario.nombreCompleto,
          correo:         usuario.correo,
          rol:            usuario.rol,
        },
      },
    };
  }

  // ── Logout ────────────────────────────────────────────────
  async logout(userId: string) {
    await this.usersService.actualizarRefreshToken(userId, null);
    return { ok: true, mensaje: 'Sesión cerrada correctamente' };
  }

  // ── Refresh token ─────────────────────────────────────────
  async refreshTokens(userId: string, refreshToken: string) {
    const usuario = await this.usersService.findConSecretos({ id: userId });
    if (!usuario?.activo || !usuario.refreshTokenHash)
      throw new ForbiddenException('Acceso denegado');

    const coincide = await bcrypt.compare(refreshToken, usuario.refreshTokenHash);
    if (!coincide) throw new ForbiddenException('Token inválido');

    const tokens = await this._generarTokens(usuario.id, usuario.username, usuario.rol);
    const refreshHash = await bcrypt.hash(tokens.refresh_token, 10);
    await this.usersService.actualizarRefreshToken(usuario.id, refreshHash);

    return { ok: true, data: tokens };
  }

  // ── Forgot password ───────────────────────────────────────
  // Siempre responde lo mismo para no revelar si el usuario existe.
  async forgotPassword(username: string) {
    const respuesta = {
      ok: true,
      mensaje: 'Si el usuario existe y tiene correo, recibirá un enlace para cambiar su contraseña.',
      data: null,
    };

    const usuario = await this.usersService.findByUsername(username);
    if (!usuario?.correo) return respuesta;

    const resetToken = crypto.randomBytes(32).toString('hex');
    await this.usersService.guardarResetToken(usuario.id, resetToken);

    const frontend = origenesPermitidos(this.config.get('FRONTEND_URL'))[0];
    if (!frontend) return respuesta;

    // El token va en el fragmento (#): el navegador no lo manda a ningún servidor.
    const enlace = `${frontend}/auth/reset-password#u=${encodeURIComponent(usuario.username)}&t=${resetToken}`;
    await this.correo.enviar({
      para: usuario.correo,
      asunto: 'SIPAE: cambia tu contraseña',
      texto:
        `Hola ${usuario.nombreCompleto}:\n\n` +
        `Pediste cambiar tu contraseña de SIPAE. Abre este enlace en los próximos 30 minutos:\n${enlace}\n\n` +
        'Si no lo pediste, ignora este correo; tu contraseña sigue igual.',
    });
    return respuesta;
  }

  // ── Reset password ────────────────────────────────────────
  async resetPassword(username: string, token: string, newPassword: string) {
    const usuario = await this.usersService.validarResetToken(username, token);
    if (!usuario)
      throw new BadRequestException('Token inválido o expirado');

    await this.usersService.resetearPassword(usuario.id, newPassword);
    return { ok: true, mensaje: 'Contraseña actualizada correctamente' };
  }

  // ── Change password (usuario autenticado) ─────────────────
  async changePassword(userId: string, dto: ChangePasswordDto) {
    const usuario = await this.usersService.findConSecretos({ id: userId });
    if (!usuario) throw new BadRequestException('Usuario no encontrado');
    const ok = await bcrypt.compare(dto.passwordActual, usuario.passwordHash);
    if (!ok) throw new BadRequestException('La contraseña actual es incorrecta');

    await this.usersService.cambiarPassword(userId, dto.passwordNuevo);
    return { ok: true, mensaje: 'Contraseña cambiada correctamente' };
  }

  // ── Helper privado ────────────────────────────────────────
  private async _generarTokens(userId: string, username: string, rol: string) {
    const payload = { sub: userId, username, rol };
    const [access_token, refresh_token] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret:    this.config.get('JWT_SECRET'),
        expiresIn: this.config.get('JWT_EXPIRES_IN'),
      }),
      this.jwtService.signAsync(payload, {
        secret:    this.config.get('JWT_REFRESH_SECRET'),
        expiresIn: this.config.get('JWT_REFRESH_EXPIRES_IN'),
      }),
    ]);
    return { access_token, refresh_token, token_type: 'Bearer' };
  }
}