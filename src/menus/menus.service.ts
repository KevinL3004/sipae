import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { createHash } from 'node:crypto';
import { MenuOficial, EstadoMenu } from './menu-oficial.entity.js';
import { Alimento } from './alimento.entity.js';
import { DiaMenu } from './dia-menu.entity.js';
import { IngredienteDia } from './ingrediente-dia.entity.js';
import { CreateMenuDto } from './dto/create-menu.dto.js';
import { CreateAlimentoDto } from './dto/create-alimento.dto.js';
import { UpdateAlimentoDto } from './dto/update-alimento.dto.js';
import { vincularAlimentos } from './catalogo.js';
import { TecnicoMineduc } from '../escuelas/tecnico-mineduc.entity.js';
import { MenuDistribucion } from './menu-distribucion.entity.js';
import { MenuRacionItem } from './menu-racion-item.entity.js';
import { Escuela } from '../escuelas/escuela.entity.js';
import { Usuario } from '../users/usuario.entity.js';
import { UsuarioEscuela } from '../escuelas/usuario-escuela.entity.js';
import { CreateMenuDocumentDto, DistributeMenuDto } from './dto/create-menu-document.dto.js';
import { CreateMenuRacionItemDto, ReplaceMenuRacionItemsDto } from './dto/create-menu-racion-item.dto.js';
import { UpdateMenuDatosDto } from './dto/update-menu-datos.dto.js';
import { IaService } from '../ia/ia.service.js';
import { IaRegistro } from '../ia/ia-registro.entity.js';
import { aRenglones, VERSION_INSTRUCCIONES } from '../ia/extraccion-menu.js';

export function cantidadPorPorcion(item: { cantidad: number | string; porcionesReceta?: number | null }): number {
  const cantidad = Number(item.cantidad);
  return item.porcionesReceta && item.porcionesReceta > 0
    ? Number((cantidad / item.porcionesReceta).toFixed(4))
    : cantidad;
}

@Injectable()
export class MenusService {
  constructor(
    @InjectRepository(MenuOficial)
    private readonly menuRepo: Repository<MenuOficial>,
    @InjectRepository(Alimento)
    private readonly alimentoRepo: Repository<Alimento>,
    @InjectRepository(DiaMenu)
    private readonly diaRepo: Repository<DiaMenu>,
    @InjectRepository(IngredienteDia)
    private readonly ingRepo: Repository<IngredienteDia>,
    @InjectRepository(TecnicoMineduc)
    private readonly tecnicoRepo: Repository<TecnicoMineduc>,
    @InjectRepository(MenuDistribucion)
    private readonly distribucionRepo: Repository<MenuDistribucion>,
    @InjectRepository(MenuRacionItem)
    private readonly racionRepo: Repository<MenuRacionItem>,
    @InjectRepository(Escuela)
    private readonly escuelaRepo: Repository<Escuela>,
    @InjectRepository(Usuario)
    private readonly usuarioRepo: Repository<Usuario>,
    @InjectRepository(UsuarioEscuela)
    private readonly usuarioEscuelaRepo: Repository<UsuarioEscuela>,
    @InjectRepository(IaRegistro)
    private readonly iaRegistroRepo: Repository<IaRegistro>,
    private readonly ia: IaService,
  ) {}

  // ── Alimentos ────────────────────────────────────────────
  async getAlimentos() {
    return this.alimentoRepo.find({
      where: { activo: true },
      order: { nombre: 'ASC' },
    });
  }

  async crearAlimento(dto: CreateAlimentoDto) {
    const alimento = this.alimentoRepo.create(dto);
    return this.alimentoRepo.save(alimento);
  }

  async actualizarAlimento(id: string, dto: UpdateAlimentoDto) {
    const alimento = await this.alimentoRepo.findOne({ where: { id } });
    if (!alimento) throw new NotFoundException('Alimento no encontrado');
    Object.assign(alimento, dto);
    return this.alimentoRepo.save(alimento);
  }

  // ── Menús ────────────────────────────────────────────────
  async findAll() {
    return this.menuRepo.find({
      relations: { distribuciones: { escuela: true } },
      order: { creadoEn: 'DESC' },
    });
  }

  async findVisibleForUser(usuarioId: string, rol: string) {
    if (rol === 'tecnico_mineduc') return this.findAll();
    const asignaciones = await this.usuarioEscuelaRepo.find({
      where: { usuario: { id: usuarioId }, activo: true },
      relations: { escuela: true },
    });
    const escuelaIds = [...new Set(asignaciones.map(asignacion => asignacion.escuela.id))];
    if (!escuelaIds.length) return [];
    const distribuciones = await this.distribucionRepo.find({
      where: {
        escuela: { id: In(escuelaIds) },
        menu: { estado: In([EstadoMenu.PUBLICADO, EstadoMenu.VIGENTE]) } as any,
      },
      relations: { menu: true, escuela: true },
      order: { distribuidoEn: 'DESC' },
    });
    const menus = new Map<string, any>();
    for (const distribucion of distribuciones) {
      const menu = menus.get(distribucion.menu.id) ?? { ...distribucion.menu, distribuciones: [] };
      menu.distribuciones.push({ escuela: distribucion.escuela, distribuidoEn: distribucion.distribuidoEn });
      menus.set(distribucion.menu.id, menu);
    }
    return [...menus.values()];
  }

  async findVisibleById(id: string, usuarioId: string, rol: string) {
    const menu = await this.findById(id);
    if (rol === 'tecnico_mineduc') return menu;
    const schoolAssignments = await this.usuarioEscuelaRepo.find({
      where: { usuario: { id: usuarioId }, activo: true },
      select: { escuela: { id: true } },
    });
    const escuelaIds = schoolAssignments.map(asignacion => asignacion.escuela?.id).filter((value): value is string => Boolean(value));
    if (!escuelaIds.length) throw new NotFoundException('El menú no está distribuido a una escuela asignada a este usuario');
    const distribucion = await this.distribucionRepo.findOne({
      where: { menu: { id }, escuela: { id: In(escuelaIds) } },
    });
    if (!distribucion || ![EstadoMenu.PUBLICADO, EstadoMenu.VIGENTE].includes(menu.estado)) {
      throw new NotFoundException('El menú no está disponible para las escuelas asignadas a este usuario');
    }
    return menu;
  }

  async crearDesdeDocumento(dto: CreateMenuDocumentDto, file: Express.Multer.File, usuarioId: string) {
    if (!file?.buffer?.length) throw new BadRequestException('Debes adjuntar un documento PDF');
    if (file.buffer.subarray(0, 5).toString() !== '%PDF-') {
      throw new BadRequestException('El archivo no contiene una cabecera PDF válida');
    }

    const tecnico = await this.tecnicoRepo.findOne({ where: { usuario: { id: usuarioId } } });
    if (!tecnico) throw new NotFoundException('No existe un técnico asociado a este usuario');

    const menu = this.menuRepo.create({
      ...dto,
      tecnico: { id: tecnico.id } as any,
      documentoContenido: file.buffer,
      documentoNombre: file.originalname.slice(0, 255),
      documentoMimeType: 'application/pdf',
      documentoTamanoBytes: file.size,
      estado: EstadoMenu.BORRADOR,
    });
    const guardado = await this.menuRepo.save(menu);
    // Se vuelve a leer para no devolver el PDF completo en la respuesta.
    return this.findById(guardado.id);
  }

  async getDocumento(id: string, usuarioId: string, rol: string): Promise<{ nombre: string; contenido: Buffer }> {
    const menu = await this.findVisibleById(id, usuarioId, rol);
    const contenido = await this.contenidoDocumento(id);
    return { nombre: menu.documentoNombre || 'menu.pdf', contenido };
  }

  private async contenidoDocumento(id: string): Promise<Buffer> {
    const fila = await this.menuRepo.findOne({ where: { id }, select: { id: true, documentoContenido: true } });
    if (!fila?.documentoContenido?.length) {
      throw new NotFoundException('Este menú no tiene el documento guardado; vuelve a subir el PDF');
    }
    return fila.documentoContenido;
  }

  // Lee el PDF del menú con IA y devuelve una propuesta. No guarda renglones:
  // la técnico revisa, edita y confirma con reemplazarItemsRacion.
  async extraerConIa(id: string, usuarioId: string) {
    const menu = await this.findById(id);
    if (menu.estado !== EstadoMenu.BORRADOR) {
      throw new BadRequestException('Sólo se puede leer con IA un menú en borrador');
    }
    const pdf = await this.contenidoDocumento(id);
    const registro = this.iaRegistroRepo.create({
      tipo: 'extraccion_menu',
      modelo: this.ia.modelo,
      menuId: id,
      documentoNombre: menu.documentoNombre,
      documentoSha256: createHash('sha256').update(pdf).digest('hex'),
      documentoBytes: pdf.length,
      instruccionesVersion: VERSION_INSTRUCCIONES,
      creadoPor: usuarioId,
    });
    try {
      const salida = await this.ia.extraerMenu(pdf);
      Object.assign(registro, {
        modelo: salida.modelo,
        respuesta: salida.resultado,
        tokensEntrada: salida.tokensEntrada,
        tokensSalida: salida.tokensSalida,
      });
      await this.iaRegistroRepo.save(registro);
      await this.menuRepo.update(id, { extraccionIa: salida.resultado as any });
      return {
        iaRegistroId: registro.id,
        modelo: salida.modelo,
        extraccion: salida.resultado,
        renglones: aRenglones(salida.resultado),
        nota: 'Propuesta de la IA. Revísala contra el PDF antes de guardar; nada se guarda hasta que confirmes.',
      };
    } catch (error) {
      if (this.ia.configurada) {
        registro.decision = 'error';
        registro.error = error instanceof Error ? error.message.slice(0, 2000) : 'Error desconocido';
        await this.iaRegistroRepo.save(registro);
      }
      throw error;
    }
  }

  async registrarDecisionIa(menuId: string, iaRegistroId: string, decision: 'aceptada' | 'editada' | 'rechazada', usuarioId: string) {
    const registro = await this.iaRegistroRepo.findOne({ where: { id: iaRegistroId, menuId } });
    if (!registro) throw new NotFoundException('No se encontró esa lectura con IA para este menú');
    if (registro.decision !== 'pendiente') {
      throw new BadRequestException('Esa lectura con IA ya tiene una decisión registrada');
    }
    await this.iaRegistroRepo.update(registro.id, { decision, decididoPor: usuarioId, decididoEn: new Date() });
    return { ok: true, mensaje: decision === 'rechazada' ? 'Lectura con IA descartada' : 'Decisión registrada' };
  }

  async actualizarDatos(id: string, dto: UpdateMenuDatosDto) {
    const menu = await this.findById(id);
    if (menu.estado !== EstadoMenu.BORRADOR) {
      throw new BadRequestException('Sólo se pueden editar los datos de un menú en borrador');
    }
    const fechaInicio = dto.fechaInicio ?? menu.fechaInicio;
    const fechaFin = dto.fechaFin ?? menu.fechaFin;
    if (fechaFin < fechaInicio) throw new BadRequestException('La fecha final debe ser posterior a la inicial');
    const cambios: Partial<MenuOficial> = {};
    if (dto.nombre !== undefined) cambios.nombre = dto.nombre;
    if (dto.descripcion !== undefined) cambios.descripcion = dto.descripcion;
    if (dto.fechaInicio !== undefined) cambios.fechaInicio = dto.fechaInicio;
    if (dto.fechaFin !== undefined) cambios.fechaFin = dto.fechaFin;
    if (dto.departamento !== undefined) cambios.departamento = dto.departamento;
    if (dto.niveles !== undefined) cambios.niveles = dto.niveles;
    if (Object.keys(cambios).length) await this.menuRepo.update(id, cambios);
    return this.findById(id);
  }

  async distribuir(id: string, dto: DistributeMenuDto, usuarioId: string) {
    const menu = await this.findById(id);
    if (menu.estado !== EstadoMenu.PUBLICADO && menu.estado !== EstadoMenu.VIGENTE) {
      throw new BadRequestException('Publica el menú antes de distribuirlo');
    }
    const escuelas = await this.escuelaRepo.find({ where: { id: In(dto.escuelaIds), activa: true } });
    if (escuelas.length !== new Set(dto.escuelaIds).size) {
      throw new NotFoundException('Una o más escuelas no existen');
    }
    const usuario = await this.usuarioRepo.findOne({ where: { id: usuarioId } });
    if (!usuario) throw new NotFoundException('Usuario autenticado no encontrado');

    const existentes = await this.distribucionRepo.find({ where: { menu: { id } } });
    const idsExistentes = new Set(existentes.map(item => item.escuela.id));
    const nuevas = escuelas.filter(escuela => !idsExistentes.has(escuela.id));
    if (nuevas.length) {
      await this.distribucionRepo.save(nuevas.map(escuela => this.distribucionRepo.create({
        menu: { id } as any,
        escuela,
        distribuidoPor: usuario,
      })));
    }
    return { ok: true, mensaje: 'Menú distribuido a las escuelas seleccionadas', data: { distribuidas: nuevas.length } };
  }

  async getDistribuidosPorEscuela(escuelaId: string, usuarioId: string, rol: string) {
    if (rol !== 'tecnico_mineduc') {
      const asignacion = await this.usuarioEscuelaRepo.findOne({
        where: { escuela: { id: escuelaId }, usuario: { id: usuarioId }, activo: true },
      });
      if (!asignacion) throw new NotFoundException('No tienes acceso a esta escuela');
    }
    return this.distribucionRepo.find({
      where: {
        escuela: { id: escuelaId },
        menu: { estado: In([EstadoMenu.PUBLICADO, EstadoMenu.VIGENTE]) } as any,
      },
      relations: { menu: true },
      order: { distribuidoEn: 'DESC' },
    });
  }

  async reemplazarItemsRacion(menuId: string, dto: ReplaceMenuRacionItemsDto, usuarioId: string) {
    const items: CreateMenuRacionItemDto[] = dto.items;
    const menu = await this.findById(menuId);
    if (menu.estado !== EstadoMenu.BORRADOR) {
      throw new BadRequestException('Sólo se pueden editar opciones de ración mientras el menú está en borrador');
    }
    if (dto.iaRegistroId) {
      await this.registrarDecisionIa(menuId, dto.iaRegistroId, dto.iaDecision ?? 'editada', usuarioId);
    }
    await this.racionRepo.delete({ menu: { id: menuId } as any });
    if (!items.length) return { ok: true, mensaje: 'Se eliminaron las opciones de ración' };
    const registros = items.map(item => this.racionRepo.create({ ...item, menu: { id: menuId } as any }));
    await this.racionRepo.save(registros);
    const alimentosNuevos = await vincularAlimentos(this.alimentoRepo, this.racionRepo, registros);
    return { ok: true, mensaje: 'Opciones oficiales guardadas', data: { cantidad: registros.length, alimentosNuevos } };
  }

  async sugerirItemsPlan(menuId: string, opcionCodigo: string, grupoBeneficiario: string, estudiantes: number, usuarioId: string, rol: string) {
    if (!Number.isInteger(estudiantes) || estudiantes < 1) {
      throw new BadRequestException('La cantidad de estudiantes debe ser un entero mayor que cero');
    }
    const menu = await this.findVisibleById(menuId, usuarioId, rol);
    const items = await this.racionRepo.find({ where: { menu: { id: menuId }, opcionCodigo, grupoBeneficiario } });
    if (!items.length) throw new NotFoundException('No hay renglones capturados para esa opción y grupo');
    const alimentoIds = [...new Set(items.map(item => item.alimentoId).filter((id): id is string => Boolean(id)))];
    const alimentos = alimentoIds.length
      ? await this.alimentoRepo.find({ where: { id: In(alimentoIds) } })
      : [];
    const alimentosPorId = new Map(alimentos.map(alimento => [alimento.id, alimento]));
    return {
      menuId,
      menu: menu.nombre,
      opcionCodigo,
      grupoBeneficiario,
      estudiantes,
      nota: 'Sugerencia matemática basada únicamente en las cantidades transcritas del documento; revisar contra el PDF antes de comprar. Los precios son manuales y no son una cotización oficial.',
      items: items.map(item => {
        const alimento = item.alimentoId ? alimentosPorId.get(item.alimentoId) : undefined;
        return {
        alimentoId: item.alimentoId,
        alimentoNombre: item.alimentoNombre,
        presentacion: item.presentacion,
        // Las recetas oficiales vienen para N porciones (por ejemplo 40): se divide antes de multiplicar.
        cantidadPorBeneficiario: cantidadPorPorcion(item),
        unidad: item.unidad,
        cantidadTotal: Number((cantidadPorPorcion(item) * estudiantes).toFixed(3)),
        origenCompra: item.origenCompra,
        grupoNutriente: item.grupoNutriente,
        tipoCompra: alimento?.tipoCompra ?? 'por_definir',
        origenCompraCatalogo: alimento?.origenCompra ?? 'por_definir',
        precioReferenciaQ: alimento?.precioRefQ == null ? null : Number(alimento.precioRefQ),
        fuentePrecio: alimento?.precioRefFuente ?? null,
        fechaPrecio: alimento?.precioRefFecha ?? null,
        zonaPrecio: alimento?.precioRefZona ?? null,
        alertaPrecio: alimento?.precioRefQ == null
          ? 'Precio no definido; confirmar precio local antes de presupuestar.'
          : 'Precio de referencia manual; validar vigencia y proveedor.',
        };
      }),
    };
  }

  async findById(id: string) {
    const menu = await this.menuRepo.findOne({ where: { id } });
    if (!menu) throw new NotFoundException('Menú no encontrado');
    return menu;
  }

  async findVigente() {
    const hoy = new Date().toISOString().split('T')[0];
    return this.menuRepo.findOne({
      where: { estado: EstadoMenu.VIGENTE },
    });
  }

  async crear(dto: CreateMenuDto, usuarioId: string) {
    const tecnico = await this.tecnicoRepo.findOne({
      where: { usuario: { id: usuarioId } },
      relations: { usuario: true },
    });

    if (!tecnico) {
      throw new NotFoundException('No existe un técnico asociado a este usuario');
    }

    const menu = this.menuRepo.create({
      nombre:      dto.nombre,
      descripcion: dto.descripcion,
      fechaInicio: dto.fechaInicio,
      fechaFin:    dto.fechaFin,
      tecnico:     { id: tecnico.id } as any,
    });

    if (dto.dias?.length) {
      menu.dias = await Promise.all(
        dto.dias.map(async (dDto) => {
          const dia = this.diaRepo.create({
            semanaNumero:        dDto.semanaNumero,
            dia:                 dDto.dia,
            descripcionRefaccion: dDto.descripcionRefaccion,
            kcalEstimadas:       dDto.kcalEstimadas,
            observaciones:       dDto.observaciones,
          });
          if (dDto.ingredientes?.length) {
            dia.ingredientes = dDto.ingredientes.map((i) =>
              this.ingRepo.create({
                alimento:               { id: i.alimentoId } as any,
                cantidadPorEstudianteG: i.cantidadPorEstudianteG,
                unidad:                 i.unidad ?? 'g',
              }),
            );
          }
          return dia;
        }),
      );
    }

    return this.menuRepo.save(menu);
  }

  async publicar(id: string) {
    await this.findById(id);
    await this.menuRepo.update(id, { estado: EstadoMenu.PUBLICADO });
    return { ok: true, mensaje: 'Menú publicado correctamente' };
  }

  async marcarVigente(id: string) {
    // Vencer el anterior vigente si existe
    await this.menuRepo.update(
      { estado: EstadoMenu.VIGENTE },
      { estado: EstadoMenu.VENCIDO },
    );
    await this.menuRepo.update(id, { estado: EstadoMenu.VIGENTE });
    return { ok: true, mensaje: 'Menú marcado como vigente' };
  }
}