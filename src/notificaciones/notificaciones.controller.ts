import {
  Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Patch, Post, Req,
  ServiceUnavailableException, UnauthorizedException, UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { createHash, timingSafeEqual } from 'crypto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { NotificacionesService } from './notificaciones.service.js';
import { PreferenciasAvisosDto } from './dto/preferencias.dto.js';
import type { UsuarioToken } from '../escuelas/acceso-escuela.js';

interface ReqConUsuario { user: UsuarioToken }

// Cada persona ve y maneja solo sus avisos.
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('notificaciones')
export class NotificacionesController {
  constructor(private readonly servicio: NotificacionesService) {}

  @Get()
  listar(@Req() req: ReqConUsuario) {
    return this.servicio.listar(req.user);
  }

  @Patch('leidas')
  marcarTodas(@Req() req: ReqConUsuario) {
    return this.servicio.marcarTodas(req.user);
  }

  @Patch(':id/leida')
  marcarLeida(@Param('id', ParseUUIDPipe) id: string, @Req() req: ReqConUsuario) {
    return this.servicio.marcarLeida(id, req.user);
  }

  @Get('preferencias')
  preferencias(@Req() req: ReqConUsuario) {
    return this.servicio.preferencias(req.user);
  }

  @Patch('preferencias')
  cambiarPreferencias(@Body() dto: PreferenciasAvisosDto, @Req() req: ReqConUsuario) {
    return this.servicio.cambiarPreferencias(req.user, dto.avisosCorreo);
  }
}

// La tarea programada de GitHub Actions llama aquí cada mañana con la clave CRON_SECRET.
@Controller('notificaciones')
export class TareaAvisosController {
  constructor(
    private readonly servicio: NotificacionesService,
    private readonly config: ConfigService,
  ) {}

  @Post('generar')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  generar(@Headers('x-cron-secret') clave: string | undefined) {
    const esperada = this.config.get<string>('CRON_SECRET');
    if (!esperada || esperada.length < 32) {
      throw new ServiceUnavailableException('Los recordatorios automáticos no están configurados (falta CRON_SECRET)');
    }
    if (!claveCorrecta(clave, esperada)) throw new UnauthorizedException('Clave incorrecta');
    return this.servicio.generarYEnviar();
  }
}

// Compara las claves sin revelar por el tiempo de respuesta cuántos caracteres coinciden.
export function claveCorrecta(recibida: string | undefined, esperada: string): boolean {
  if (!recibida) return false;
  const a = createHash('sha256').update(recibida).digest();
  const b = createHash('sha256').update(esperada).digest();
  return timingSafeEqual(a, b);
}
