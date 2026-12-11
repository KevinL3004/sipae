import {
    BadRequestException, Controller, Get, Post, Patch,
    Param, Body, UseGuards, ParseUUIDPipe, Req, UploadedFile,
    UseInterceptors, Res
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { extname } from 'node:path';
import { ComprasService } from './compras.service.js';
import { CreateProveedorDto } from './dto/create-proveedor.dto.js';
import { CreateCompraDto, RechazarCompraDto, RecepcionCompraDto } from './dto/create-compra.dto.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';

// La OPF registra y recibe; la técnico y el director revisan. El supervisor solo consulta.
// Todos, menos la técnico, solo en las escuelas a las que están asignados.
const OPF = ['director', 'docente_encargado', 'secretaria_opf'];
const TODOS = ['tecnico_mineduc', 'supervisor', ...OPF];

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('compras')
export class ComprasController {
    constructor(private readonly comprasService: ComprasService) { }

    // ── Asignaciones (se crean en Planificación) ──────────────
    @Get('asignaciones/:escuelaId')
    @Roles(...TODOS)
    getAsignaciones(@Param('escuelaId', ParseUUIDPipe) id: string, @Req() req: any) {
        return this.comprasService.getAsignaciones(id, req.user);
    }

    @Get('asignaciones/:escuelaId/activa')
    @Roles(...TODOS)
    getAsignacionActiva(@Param('escuelaId', ParseUUIDPipe) id: string, @Req() req: any) {
        return this.comprasService.getAsignacionActiva(id, req.user);
    }

    @Patch('asignaciones/:id/cerrar')
    @Roles('tecnico_mineduc')
    cerrarAsignacion(@Param('id', ParseUUIDPipe) id: string) {
        return this.comprasService.cerrarAsignacion(id);
    }

    // POST /api/v1/compras/factura-fel/:escuelaId — lee el XML de la factura electrónica (FEL)
    // y propone los datos de la compra. Se lee en el servidor, sin IA, y no se guarda.
    @Post('factura-fel/:escuelaId')
    @Roles(...OPF)
    @UseInterceptors(FileInterceptor('xml', {
        storage: memoryStorage(),
        limits: { fileSize: 2 * 1024 * 1024, files: 1 },
        fileFilter: (_request, file, callback) => {
            const valid = extname(file.originalname).toLowerCase() === '.xml'
                && ['text/xml', 'application/xml', 'application/octet-stream'].includes(file.mimetype);
            callback(valid ? null : new BadRequestException('Sube el archivo XML de la factura (termina en .xml)'), valid);
        },
    }))
    leerFacturaFel(@Param('escuelaId', ParseUUIDPipe) escuelaId: string, @UploadedFile() file: Express.Multer.File, @Req() req: any) {
        if (!file?.buffer?.length) throw new BadRequestException('Sube el archivo XML de la factura');
        return this.comprasService.leerFacturaFel(escuelaId, file.buffer.toString('utf8'), req.user);
    }

    // ── Proveedores (los elige la OPF) ────────────────────────
    @Get('proveedores/:escuelaId')
    @Roles(...TODOS)
    getProveedores(@Param('escuelaId', ParseUUIDPipe) id: string, @Req() req: any) {
        return this.comprasService.getProveedores(id, req.user);
    }

    @Post('proveedores')
    @Roles(...OPF)
    crearProveedor(@Body() dto: CreateProveedorDto, @Req() req: any) {
        return this.comprasService.crearProveedor(dto, req.user);
    }

    @Patch('proveedores/:id/toggle')
    @Roles(...OPF)
    toggleProveedor(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
        return this.comprasService.toggleProveedor(id, req.user);
    }

    // ── Planes confirmados, listos para comprar ───────────────
    @Get('planes/:escuelaId')
    @Roles(...TODOS)
    getPlanes(@Param('escuelaId', ParseUUIDPipe) id: string, @Req() req: any) {
        return this.comprasService.getPlanes(id, req.user);
    }

    // ── Compras realizadas ────────────────────────────────────
    @Get('realizadas/:escuelaId')
    @Roles(...TODOS)
    getCompras(@Param('escuelaId', ParseUUIDPipe) id: string, @Req() req: any) {
        return this.comprasService.getCompras(id, req.user);
    }

    @Post('realizadas')
    @Roles(...OPF)
    registrarCompra(@Body() dto: CreateCompraDto, @Req() req: any) {
        return this.comprasService.registrarCompra(dto, req.user);
    }

    @Post('realizadas/:id/factura')
    @Roles(...OPF)
    @UseInterceptors(FileInterceptor('factura', {
        storage: memoryStorage(),
        limits: { fileSize: 8 * 1024 * 1024, files: 1 },
    }))
    async cargarFactura(@Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: Express.Multer.File, @Req() req: any) {
        const data = await this.comprasService.cargarFactura(id, file, req.user);
        return { ok: true, mensaje: 'Factura adjuntada correctamente', data };
    }

    @Get('realizadas/:id/factura')
    @Roles(...TODOS)
    async descargarFactura(@Param('id', ParseUUIDPipe) id: string, @Req() req: any, @Res() response: Response) {
        const compra = await this.comprasService.getFactura(id, req.user);
        const nombre = (compra.facturaNombreOriginal || 'factura').replace(/["\r\n\\]/g, '_');
        response.setHeader('Content-Type', compra.facturaMimeType || 'application/octet-stream');
        response.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
        response.setHeader('X-Content-Type-Options', 'nosniff');
        response.send(compra.facturaContenido);
    }

    @Get('realizadas/:id/conciliacion')
    @Roles(...TODOS)
    conciliacion(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
        return this.comprasService.getConciliacion(id, req.user);
    }

    // La OPF anota si el producto llegó completo y en buen estado.
    @Patch('realizadas/:id/recepcion')
    @Roles(...OPF)
    registrarRecepcion(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RecepcionCompraDto, @Req() req: any) {
        return this.comprasService.registrarRecepcion(id, dto, req.user);
    }

    @Patch('realizadas/:id/verificar')
    @Roles('tecnico_mineduc', 'director')
    verificarCompra(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
        return this.comprasService.verificarCompra(id, req.user);
    }

    @Patch('realizadas/:id/rechazar')
    @Roles('tecnico_mineduc', 'director')
    rechazarCompra(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RechazarCompraDto, @Req() req: any) {
        return this.comprasService.rechazarCompra(id, dto, req.user);
    }

    // ── Resumen presupuestario ────────────────────────────────
    @Get('resumen/:escuelaId')
    @Roles(...TODOS)
    getResumen(@Param('escuelaId', ParseUUIDPipe) id: string, @Req() req: any) {
        return this.comprasService.getResumenPresupuestario(id, req.user);
    }
}
