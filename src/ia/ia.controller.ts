import {
  BadRequestException, Controller, ForbiddenException, Get, NotFoundException, Param, Post, Req, UploadedFile,
  UseGuards, UseInterceptors,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { memoryStorage } from 'multer';
import { extname } from 'node:path';
import { createHash } from 'node:crypto';
import { Repository } from 'typeorm';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { IaService, MAX_BYTES_PDF_IA } from './ia.service.js';
import { IaRegistro } from './ia-registro.entity.js';
import { FORMULARIOS_IA, VERSION_FORMULARIOS, formularioIa } from './formularios-ia.js';

// Tipos de archivo que Gemini lee directamente: PDF y fotos.
export const TIPOS_DOCUMENTO: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

@UseGuards(JwtAuthGuard)
@Controller('ia')
export class IaController {
  constructor(
    private readonly ia: IaService,
    @InjectRepository(IaRegistro) private readonly registros: Repository<IaRegistro>,
  ) {}

  // GET /api/v1/ia/formularios — qué formularios puede llenar con IA el usuario y si la IA está activa.
  @Get('formularios')
  formularios(@Req() req: any) {
    const data = Object.entries(FORMULARIOS_IA)
      .filter(([, f]) => f.roles.includes(req.user.rol))
      .map(([clave, f]) => ({ clave, titulo: f.titulo, documento: f.documento }));
    return { ok: true, data: { configurada: this.ia.configurada, formularios: data } };
  }

  // POST /api/v1/ia/formularios/:clave — lee el documento y propone valores. No guarda el documento ni el formulario.
  @Post('formularios/:clave')
  @Throttle({ default: { ttl: 60 * 60_000, limit: 30 } })
  @UseInterceptors(FileInterceptor('documento', {
    storage: memoryStorage(),
    limits: { fileSize: MAX_BYTES_PDF_IA, files: 1 },
    fileFilter: (_request, file, callback) => {
      const tipo = TIPOS_DOCUMENTO[extname(file.originalname).toLowerCase()];
      const valido = tipo !== undefined && tipo === file.mimetype;
      callback(valido ? null : new BadRequestException('Sube un PDF o una foto (JPG, PNG o WEBP)'), valido);
    },
  }))
  async llenar(@Param('clave') clave: string, @UploadedFile() file: Express.Multer.File, @Req() req: any) {
    const formulario = formularioIa(clave);
    if (!formulario) throw new NotFoundException('Ese formulario no se llena con IA');
    if (!formulario.roles.includes(req.user.rol)) throw new ForbiddenException('Tu rol no llena este formulario');
    if (!file?.buffer?.length) throw new BadRequestException('Sube el documento');

    const registro = this.registros.create({
      tipo: `formulario_${clave}`,
      modelo: this.ia.modelo,
      documentoNombre: file.originalname.slice(0, 255),
      documentoSha256: createHash('sha256').update(file.buffer).digest('hex'),
      documentoBytes: file.size,
      instruccionesVersion: VERSION_FORMULARIOS,
      creadoPor: req.user.sub,
    });
    try {
      const salida = await this.ia.llenarFormulario(formulario, file.buffer, file.mimetype);
      Object.assign(registro, {
        modelo: salida.modelo,
        respuesta: salida.resultado,
        tokensEntrada: salida.tokensEntrada,
        tokensSalida: salida.tokensSalida,
      });
      await this.registros.save(registro);
      const encontrados = Object.keys(salida.resultado.campos).length;
      return {
        ok: true,
        mensaje: encontrados ? `La IA llenó ${encontrados} de ${formulario.campos.length} campos; revísalos antes de guardar` : 'La IA no encontró datos para este formulario en el documento',
        data: salida.resultado,
      };
    } catch (error) {
      if (this.ia.configurada) {
        registro.decision = 'error';
        registro.error = error instanceof Error ? error.message.slice(0, 2000) : 'Error desconocido';
        await this.registros.save(registro).catch(() => undefined);
      }
      throw error;
    }
  }
}
