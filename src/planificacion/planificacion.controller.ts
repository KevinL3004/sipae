import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { PlanificacionService } from './planificacion.service.js';
import { CreatePeriodoDto, UpdatePeriodoDto } from './dto/periodo.dto.js';
import { ConfirmarAsignacionDto, SugerenciaEscuelasQuery, UpdateMontoNivelDto } from './dto/asignacion.dto.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class PlanificacionController {
  constructor(private readonly servicio: PlanificacionService) {}

  // GET /api/v1/periodos
  @Get('periodos')
  listarPeriodos() {
    return this.servicio.listarPeriodos();
  }

  @Post('periodos')
  @Roles('tecnico_mineduc')
  crearPeriodo(@Body() dto: CreatePeriodoDto, @Req() req: any) {
    return this.servicio.crearPeriodo(dto, req.user.sub);
  }

  @Patch('periodos/:id')
  @Roles('tecnico_mineduc')
  actualizarPeriodo(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePeriodoDto) {
    return this.servicio.actualizarPeriodo(id, dto);
  }

  // GET /api/v1/montos-nivel
  @Get('montos-nivel')
  listarMontos() {
    return this.servicio.listarMontos();
  }

  @Patch('montos-nivel/:nivel')
  @Roles('tecnico_mineduc')
  actualizarMonto(@Param('nivel') nivel: string, @Body() dto: UpdateMontoNivelDto) {
    return this.servicio.actualizarMonto(nivel, dto.montoDiarioQ);
  }

  // GET /api/v1/asignaciones/sugerencia?menuId=&periodoId=&renglones=041,042
  @Get('asignaciones/sugerencia')
  @Roles('tecnico_mineduc')
  sugerir(@Query() q: SugerenciaEscuelasQuery) {
    return this.servicio.sugerir(q);
  }

  // POST /api/v1/asignaciones/confirmar
  @Post('asignaciones/confirmar')
  @Roles('tecnico_mineduc')
  confirmar(@Body() dto: ConfirmarAsignacionDto, @Req() req: any) {
    return this.servicio.confirmar(dto, req.user.sub);
  }

  // GET /api/v1/asignaciones?periodoId=
  @Get('asignaciones')
  @Roles('tecnico_mineduc')
  listarAsignaciones(@Query('periodoId', ParseUUIDPipe) periodoId: string) {
    return this.servicio.listarAsignaciones(periodoId);
  }
}
