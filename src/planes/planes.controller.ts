import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { PlanesService } from './planes.service.js';
import { ActualizarItemPlanDto, DiasPlanDto, GenerarPlanDto } from './dto/plan.dto.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';

// Plan automático de la OPF. La técnico puede verlo; solo la OPF lo genera, ajusta y confirma.
const OPF = ['director', 'docente_encargado', 'secretaria_opf'];

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('planes')
export class PlanesController {
  constructor(private readonly servicio: PlanesService) {}

  // GET /api/v1/planes?escuelaId=…  asignaciones de la escuela y su plan
  @Get()
  @Roles('tecnico_mineduc', ...OPF)
  listar(@Query('escuelaId', ParseUUIDPipe) escuelaId: string, @Req() req: any) {
    return this.servicio.listar(escuelaId, req.user);
  }

  // El supervisor también la usa para ver compras e inventario de sus escuelas.
  @Get('escuelas')
  @Roles('tecnico_mineduc', 'supervisor', ...OPF)
  misEscuelas(@Req() req: any) {
    return this.servicio.misEscuelas(req.user);
  }

  @Get(':id')
  @Roles('tecnico_mineduc', ...OPF)
  detalle(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.servicio.detalle(id, req.user);
  }

  @Post('generar')
  @Roles(...OPF)
  generar(@Body() dto: GenerarPlanDto, @Req() req: any) {
    return this.servicio.generar(dto, req.user);
  }

  @Patch(':id/dias')
  @Roles(...OPF)
  cambiarDias(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DiasPlanDto, @Req() req: any) {
    return this.servicio.cambiarDias(id, dto, req.user);
  }

  @Patch(':id/items/:itemId')
  @Roles(...OPF)
  actualizarItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: ActualizarItemPlanDto,
    @Req() req: any,
  ) {
    return this.servicio.actualizarItem(id, itemId, dto, req.user);
  }

  @Patch(':id/confirmar')
  @Roles(...OPF)
  confirmar(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.servicio.confirmar(id, req.user);
  }
}
