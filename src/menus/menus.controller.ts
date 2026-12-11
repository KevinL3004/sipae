import {
  BadRequestException, Controller, Get, Post, Patch,
  Param, Body, UseGuards, ParseUUIDPipe, Req, UploadedFile,
  UseInterceptors, Res
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { extname } from 'node:path';
import { MenusService } from './menus.service.js';
import { CreateMenuDto } from './dto/create-menu.dto.js';
import { CreateAlimentoDto } from './dto/create-alimento.dto.js';
import { UpdateAlimentoDto } from './dto/update-alimento.dto.js';
import { CreateMenuDocumentDto, DistributeMenuDto } from './dto/create-menu-document.dto.js';
import { ReplaceMenuRacionItemsDto } from './dto/create-menu-racion-item.dto.js';
import { DecisionIaDto, UpdateMenuDatosDto } from './dto/update-menu-datos.dto.js';
import { MAX_BYTES_PDF_IA } from '../ia/ia.service.js';
import { SugerirCompraDto } from './dto/sugerir-compra.dto.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('menus')
export class MenusController {
  constructor(private readonly menusService: MenusService) {}

  @Post('documentos')
  @Roles('tecnico_mineduc')
  @UseInterceptors(FileInterceptor('documento', {
    // El PDF queda en memoria y se guarda en la base de datos (el disco de Render no es permanente).
    storage: memoryStorage(),
    limits: { fileSize: MAX_BYTES_PDF_IA, files: 1 },
    fileFilter: (_request, file, callback) => {
      const isPdf = file.mimetype === 'application/pdf' && extname(file.originalname).toLowerCase() === '.pdf';
      callback(isPdf ? null : new BadRequestException('Sólo se permiten documentos PDF'), isPdf);
    },
  }))
  async cargarDocumento(
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: CreateMenuDocumentDto,
    @Req() req: any,
  ) {
    const menu = await this.menusService.crearDesdeDocumento(dto, file, req.user.sub);
    return { ok: true, mensaje: 'Documento oficial cargado como borrador', data: menu };
  }

  // POST /api/v1/menus/:id/extraer — lee el PDF con IA y devuelve una propuesta sin guardar nada.
  @Post(':id/extraer')
  @Roles('tecnico_mineduc')
  @Throttle({ default: { ttl: 60 * 60_000, limit: 10 } })
  extraer(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.menusService.extraerConIa(id, req.user.sub);
  }

  // PATCH /api/v1/menus/:id/extraccion/:registroId — la técnico descarta la lectura con IA.
  @Patch(':id/extraccion/:registroId')
  @Roles('tecnico_mineduc')
  decidirExtraccion(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('registroId', ParseUUIDPipe) registroId: string,
    @Body() dto: DecisionIaDto,
    @Req() req: any,
  ) {
    return this.menusService.registrarDecisionIa(id, registroId, dto.decision, req.user.sub);
  }

  @Get('escuela/:escuelaId')
  getDistribuidosPorEscuela(@Param('escuelaId', ParseUUIDPipe) escuelaId: string, @Req() req: any) {
    return this.menusService.getDistribuidosPorEscuela(escuelaId, req.user.sub, req.user.rol);
  }

  // ── Alimentos ─────────────────────────────────────────────
  // GET /api/v1/menus/alimentos
  @Get('alimentos')
  getAlimentos() {
    return this.menusService.getAlimentos();
  }

  // POST /api/v1/menus/alimentos
  @Post('alimentos')
  @Roles('tecnico_mineduc', 'director')
  crearAlimento(@Body() dto: CreateAlimentoDto) {
    return this.menusService.crearAlimento(dto);
  }

  // PATCH /api/v1/menus/alimentos/:id — precio de referencia y clasificación (solo técnico)
  @Patch('alimentos/:id')
  @Roles('tecnico_mineduc')
  actualizarAlimento(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAlimentoDto) {
    return this.menusService.actualizarAlimento(id, dto);
  }

  // ── Menús ─────────────────────────────────────────────────
  // GET /api/v1/menus
  @Get()
  findAll(@Req() req: any) {
    return this.menusService.findVisibleForUser(req.user.sub, req.user.rol);
  }

  // GET /api/v1/menus/vigente
  @Get('vigente')
  async getVigente(@Req() req: any) {
    const menus = await this.menusService.findVisibleForUser(req.user.sub, req.user.rol);
    return menus.find(menu => menu.estado === 'vigente') ?? null;
  }

  // GET /api/v1/menus/:id
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.menusService.findVisibleById(id, req.user.sub, req.user.rol);
  }

  // POST /api/v1/menus
  @Post()
  @Roles('tecnico_mineduc')
  crear(@Body() dto: CreateMenuDto, @Req() req: any) {
    return this.menusService.crear(dto, req.user.sub);
  }

  @Post(':id/distribuciones')
  @Roles('tecnico_mineduc')
  distribuir(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DistributeMenuDto,
    @Req() req: any,
  ) {
    return this.menusService.distribuir(id, dto, req.user.sub);
  }

  @Post(':id/opciones-racion')
  @Roles('tecnico_mineduc')
  guardarOpcionesRacion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReplaceMenuRacionItemsDto,
    @Req() req: any,
  ) {
    return this.menusService.reemplazarItemsRacion(id, dto, req.user.sub);
  }

  // PATCH /api/v1/menus/:id — datos del menú en borrador (nombre, fechas, departamento, niveles).
  @Patch(':id')
  @Roles('tecnico_mineduc')
  actualizarDatos(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateMenuDatosDto) {
    return this.menusService.actualizarDatos(id, dto);
  }

  @Get(':id/documento')
  async descargarDocumento(@Param('id', ParseUUIDPipe) id: string, @Req() req: any, @Res() response: Response) {
    const documento = await this.menusService.getDocumento(id, req.user.sub, req.user.rol);
    const nombre = documento.nombre.replace(/[^\w.\- áéíóúñÁÉÍÓÚÑ]/g, '_');
    response.attachment(nombre.toLowerCase().endsWith('.pdf') ? nombre : `${nombre}.pdf`);
    response.type('application/pdf');
    return response.send(documento.contenido);
  }

  @Post(':id/sugerencia-compra')
  sugerirCompraPost(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SugerirCompraDto,
    @Req() req: any,
  ) {
    return this.menusService.sugerirItemsPlan(id, body.opcionCodigo, body.grupoBeneficiario, body.estudiantes, req.user.sub, req.user.rol);
  }
  // PATCH /api/v1/menus/:id/publicar
  @Patch(':id/publicar')
  @Roles('tecnico_mineduc')
  publicar(@Param('id', ParseUUIDPipe) id: string) {
    return this.menusService.publicar(id);
  }

  // PATCH /api/v1/menus/:id/vigente
  @Patch(':id/vigente')
  @Roles('tecnico_mineduc')
  marcarVigente(@Param('id', ParseUUIDPipe) id: string) {
    return this.menusService.marcarVigente(id);
  }
}