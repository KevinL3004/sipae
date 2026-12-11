import {
    Controller, Get, Post, Patch,
    Param, Body, Query, UseGuards, ParseUUIDPipe, Req
} from '@nestjs/common';
import { InventarioService } from './inventario.service.js';
import { CreateMovimientoDto } from './dto/create-movimiento.dto.js';
import { UpdateStockMinimoDto } from './dto/update-stock-minimo.dto.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';

// Consultan todos en sus escuelas (la técnico en todas); mueven existencias quienes ya podían.
const EN_ESCUELA = ['tecnico_mineduc', 'supervisor', 'director', 'docente_encargado', 'secretaria_opf'];

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('inventario')
export class InventarioController {
    constructor(private readonly inventarioService: InventarioService) { }

    // GET /api/v1/inventario/:escuelaId
    @Get(':escuelaId')
    @Roles(...EN_ESCUELA)
    getByEscuela(@Param('escuelaId', ParseUUIDPipe) escuelaId: string, @Req() req: any) {
        return this.inventarioService.getByEscuela(escuelaId, req.user);
    }

    // GET /api/v1/inventario/:escuelaId/alertas
    @Get(':escuelaId/alertas')
    @Roles(...EN_ESCUELA)
    getAlertas(@Param('escuelaId', ParseUUIDPipe) escuelaId: string, @Req() req: any) {
        return this.inventarioService.getAlertas(escuelaId, req.user);
    }

    // GET /api/v1/inventario/:escuelaId/movimientos
    @Get(':escuelaId/movimientos')
    @Roles(...EN_ESCUELA)
    getMovimientos(
        @Param('escuelaId', ParseUUIDPipe) escuelaId: string,
        @Req() req: any,
        @Query('alimentoId', new ParseUUIDPipe({ optional: true })) alimentoId?: string,
    ) {
        return this.inventarioService.getMovimientos(escuelaId, req.user, alimentoId);
    }

    // POST /api/v1/inventario/movimiento
    @Post('movimiento')
    @Roles('tecnico_mineduc', 'director', 'docente_encargado')
    registrarMovimiento(@Body() dto: CreateMovimientoDto, @Req() req: any) {
        return this.inventarioService.registrarMovimiento(dto, req.user);
    }

    // PATCH /api/v1/inventario/stock-minimo
    @Patch('stock-minimo')
    @Roles('tecnico_mineduc', 'director', 'docente_encargado')
    actualizarStockMinimo(@Body() dto: UpdateStockMinimoDto, @Req() req: any) {
        return this.inventarioService.actualizarStockMinimo(dto, req.user);
    }
}