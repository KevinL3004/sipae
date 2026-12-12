import {
    Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res, UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { CuadresService, type TipoArchivo } from './cuadres.service.js';
import { GenerarCuadreDto, ObservarCuadreDto } from './dto/cuadre.dto.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';

// La OPF prepara el cuadre, el director lo cierra y lo manda, la técnico lo aprueba o lo devuelve.
// El supervisor solo consulta. Todos, menos la técnico, solo en sus escuelas.
const OPF = ['director', 'docente_encargado', 'secretaria_opf'];
const TODOS = ['tecnico_mineduc', 'supervisor', ...OPF];
const ARCHIVOS: Record<string, TipoArchivo> = { pdf: 'pdf', excel: 'excel', mural: 'mural' };

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('cuadres')
export class CuadresController {
    constructor(private readonly cuadres: CuadresService) { }

    @Get()
    @Roles(...TODOS)
    async listar(@Query('estado') estado: string | undefined, @Req() req: any) {
        return { ok: true, data: await this.cuadres.listar(req.user, estado || undefined) };
    }

    @Get('escuela/:escuelaId')
    @Roles(...TODOS)
    async porEscuela(@Param('escuelaId', ParseUUIDPipe) escuelaId: string, @Req() req: any) {
        return { ok: true, data: await this.cuadres.listarEscuela(escuelaId, req.user) };
    }

    @Get(':id')
    @Roles(...TODOS)
    async detalle(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
        return { ok: true, data: await this.cuadres.detalle(id, req.user) };
    }

    // GET /cuadres/:id/archivo/pdf | excel | mural
    @Get(':id/archivo/:tipo')
    @Roles(...TODOS)
    async archivo(
        @Param('id', ParseUUIDPipe) id: string, @Param('tipo') tipo: string, @Req() req: any, @Res() response: Response,
    ) {
        const cual = ARCHIVOS[tipo];
        if (!cual) throw new NotFoundException('Archivo no válido');
        const archivo = await this.cuadres.archivo(id, cual, req.user);
        response.setHeader('Content-Type', archivo.tipo);
        response.setHeader('Content-Disposition', `attachment; filename="${archivo.nombre}"`);
        response.setHeader('X-Content-Type-Options', 'nosniff');
        response.setHeader('Cache-Control', 'no-store');
        response.send(archivo.contenido);
    }

    @Post('generar')
    @Roles(...OPF)
    async generar(@Body() dto: GenerarCuadreDto, @Req() req: any) {
        return { ok: true, mensaje: 'Cuadre listo para revisar', data: await this.cuadres.generar(dto.asignacionId, req.user) };
    }

    // El director aprueba el cierre y lo manda a la técnico.
    @Patch(':id/cerrar')
    @Roles('director')
    cerrar(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
        return this.cuadres.cerrar(id, req.user);
    }

    @Patch(':id/aprobar')
    @Roles('tecnico_mineduc')
    aprobar(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
        return this.cuadres.aprobar(id, req.user);
    }

    @Patch(':id/observar')
    @Roles('tecnico_mineduc')
    observar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ObservarCuadreDto, @Req() req: any) {
        return this.cuadres.observar(id, dto.observaciones, req.user);
    }
}
