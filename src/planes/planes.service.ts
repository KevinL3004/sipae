import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { PlanCompra, EstadoPlan } from '../compras/plan-compra.entity.js';
import { ItemPlanCompra } from '../compras/item-plan-compra.entity.js';
import { AsignacionPresupuesto, EstadoAsignacion } from '../compras/asignacion-presupuesto.entity.js';
import { Proveedor } from '../compras/proveedor.entity.js';
import { Periodo } from '../planificacion/periodo.entity.js';
import { MenuRacionItem } from '../menus/menu-racion-item.entity.js';
import { Alimento } from '../menus/alimento.entity.js';
import { vincularAlimentos } from '../menus/catalogo.js';
import { Inventario } from '../inventario/inventario.entity.js';
import { UsuarioEscuela } from '../escuelas/usuario-escuela.entity.js';
import { Escuela } from '../escuelas/escuela.entity.js';
import { PlanDia } from './plan-dia.entity.js';
import { ActualizarItemPlanDto, DiasPlanDto, GenerarPlanDto } from './dto/plan.dto.js';
import {
  calcularCompras, diasHabiles, indicadorAgriculturaFamiliar, ordenarOpciones, resumenSemanas,
  rotarMenus, subtotal, sugerirProveedores, type AlimentoCatalogo, type DiaPlan,
} from './plan-automatico.js';

const MINIMO_AF_POR_DEFECTO = 50;
const EDITABLE = [EstadoPlan.BORRADOR, EstadoPlan.OPTIMIZADO];

interface Usuario { sub: string; rol: string }

@Injectable()
export class PlanesService {
  constructor(
    @InjectRepository(PlanCompra) private readonly planRepo: Repository<PlanCompra>,
    @InjectRepository(ItemPlanCompra) private readonly itemRepo: Repository<ItemPlanCompra>,
    @InjectRepository(PlanDia) private readonly diaRepo: Repository<PlanDia>,
    @InjectRepository(AsignacionPresupuesto) private readonly asignacionRepo: Repository<AsignacionPresupuesto>,
    @InjectRepository(Periodo) private readonly periodoRepo: Repository<Periodo>,
    @InjectRepository(MenuRacionItem) private readonly racionRepo: Repository<MenuRacionItem>,
    @InjectRepository(Alimento) private readonly alimentoRepo: Repository<Alimento>,
    @InjectRepository(Inventario) private readonly inventarioRepo: Repository<Inventario>,
    @InjectRepository(Proveedor) private readonly proveedorRepo: Repository<Proveedor>,
    @InjectRepository(UsuarioEscuela) private readonly usuarioEscuelaRepo: Repository<UsuarioEscuela>,
    private readonly dataSource: DataSource,
  ) {}

  // La técnico ve todas las escuelas; la OPF solo las suyas.
  private async asegurarAcceso(escuelaId: string, usuario: Usuario) {
    if (usuario.rol === 'tecnico_mineduc') return;
    const asignado = await this.usuarioEscuelaRepo.exists({
      where: { escuela: { id: escuelaId }, usuario: { id: usuario.sub }, activo: true },
    });
    if (!asignado) throw new ForbiddenException('No tienes acceso a esta escuela');
  }

  // ── Escuelas que la persona puede ver: todas para la técnico, las suyas para la OPF ──
  async misEscuelas(usuario: Usuario) {
    const escuelas = usuario.rol === 'tecnico_mineduc'
      ? await this.dataSource.getRepository(Escuela).find({ where: { activa: true }, order: { nombre: 'ASC' } })
      : (await this.usuarioEscuelaRepo.find({ where: { usuario: { id: usuario.sub }, activo: true } }))
        .map(v => v.escuela).filter(e => e.activa)
        .sort((a, b) => a.nombre.localeCompare(b.nombre));
    return escuelas.map(e => ({ id: e.id, nombre: e.nombre, municipio: e.municipio, departamento: e.departamento }));
  }

  // ── Lista para la OPF: sus asignaciones y el plan de cada una ──
  async listar(escuelaId: string, usuario: Usuario) {
    await this.asegurarAcceso(escuelaId, usuario);
    const asignaciones = await this.asignacionRepo.find({
      where: { escuela: { id: escuelaId } },
      order: { periodoInicio: 'DESC' },
    });
    const planes = asignaciones.length
      ? await this.planRepo.find({ where: { asignacion: { id: In(asignaciones.map(a => a.id)) } }, order: { generadoEn: 'DESC' } })
      : [];
    // Grupos de beneficiarios de cada menú, para escoger uno cuando hay varios.
    const menuIds = [...new Set(asignaciones.map(a => a.menu.id))];
    const filas: { menuId: string; grupo: string }[] = menuIds.length
      ? await this.racionRepo.createQueryBuilder('r')
        .select('r.menu_id', 'menuId').addSelect('r.grupo_beneficiario', 'grupo')
        .where('r.menu_id IN (:...menuIds)', { menuIds }).distinct(true).getRawMany()
      : [];
    return asignaciones.map(a => {
      const plan = planes.find(p => p.asignacion.id === a.id);
      return {
        grupos: filas.filter(f => f.menuId === a.menu.id).map(f => f.grupo).sort(),
        asignacion: {
          id: a.id, estado: a.estado, menu: { id: a.menu.id, nombre: a.menu.nombre },
          periodoInicio: a.periodoInicio, periodoFin: a.periodoFin,
          montoTotalQ: Number(a.montoTotalQ), inscritos: a.inscritos, diasEfectivos: a.diasEfectivos,
        },
        plan: plan ? { id: plan.id, estado: plan.estado, costoEstimadoQ: plan.costoEstimadoQ == null ? null : Number(plan.costoEstimadoQ) } : null,
      };
    });
  }

  // ── Generar (o volver a generar) el plan de una asignación ──
  async generar(dto: GenerarPlanDto, usuario: Usuario) {
    const asignacion = await this.asignacionRepo.findOne({ where: { id: dto.asignacionId } });
    if (!asignacion) throw new NotFoundException('Asignación no encontrada');
    await this.asegurarAcceso(asignacion.escuela.id, usuario);
    if (asignacion.estado === EstadoAsignacion.CERRADA || asignacion.estado === EstadoAsignacion.AUDITADA) {
      throw new BadRequestException('La asignación ya está cerrada');
    }
    const estudiantes = asignacion.inscritos ?? 0;
    if (estudiantes < 1) throw new BadRequestException('La asignación no tiene inscritos; pide a la técnico que la revise');

    const existentes = await this.planRepo.find({ where: { asignacion: { id: asignacion.id } }, order: { generadoEn: 'DESC' } });
    if (existentes.some(p => !EDITABLE.includes(p.estado))) {
      throw new BadRequestException('Este periodo ya tiene un plan confirmado');
    }

    const { renglones, grupo } = await this.recetas(asignacion.menu.id, dto.grupoBeneficiario ?? null);
    const opciones = ordenarOpciones(renglones.map(r => r.opcionCodigo));
    const maximo = asignacion.diasEfectivos ?? (await this.periodoDe(asignacion))?.diasEfectivos ?? 0;
    const fechas = diasHabiles(asignacion.periodoInicio, asignacion.periodoFin, maximo);
    if (!fechas.length) throw new BadRequestException('El periodo no tiene días de lunes a viernes');
    const dias = rotarMenus(fechas, opciones);

    const plan = existentes[0] ?? this.planRepo.create({
      escuela: { id: asignacion.escuela.id } as any,
      asignacion: { id: asignacion.id } as any,
      usuario: { id: usuario.sub } as any,
    });
    plan.grupoBeneficiario = grupo;
    plan.numEstudiantes = estudiantes;
    const id = await this.dataSource.transaction(em =>
      this.calcularYGuardar(em, plan, asignacion, dias, renglones, this.preferencias(plan)));
    return this.detalle(id, usuario);
  }

  // ── Cambiar qué menú toca cada día (o quitar días) y recalcular ──
  async cambiarDias(planId: string, dto: DiasPlanDto, usuario: Usuario) {
    const plan = await this.planEditable(planId, usuario);
    const asignacion = await this.asignacionDe(plan);
    const { renglones } = await this.recetas(asignacion.menu.id, plan.grupoBeneficiario);
    const opciones = new Set(renglones.map(r => r.opcionCodigo));
    const fechas = new Set<string>();
    for (const dia of dto.dias) {
      if (dia.fecha < asignacion.periodoInicio || dia.fecha > asignacion.periodoFin) {
        throw new BadRequestException(`El ${dia.fecha} está fuera del periodo`);
      }
      if (!opciones.has(dia.opcionCodigo)) throw new BadRequestException(`El menú ${dia.opcionCodigo} no existe`);
      if (fechas.has(dia.fecha)) throw new BadRequestException(`El ${dia.fecha} está repetido`);
      fechas.add(dia.fecha);
    }
    if (asignacion.diasEfectivos && fechas.size > asignacion.diasEfectivos) {
      throw new BadRequestException(`El periodo tiene ${asignacion.diasEfectivos} días efectivos`);
    }
    await this.dataSource.transaction(em =>
      this.calcularYGuardar(em, plan, asignacion, dto.dias.map(d => ({ fecha: d.fecha, opcionCodigo: d.opcionCodigo })), renglones, this.preferencias(plan)));
    return this.detalle(planId, usuario);
  }

  // ── Ajustar una compra: cantidad, precio cotizado, proveedor o fecha ──
  async actualizarItem(planId: string, itemId: string, dto: ActualizarItemPlanDto, usuario: Usuario) {
    const plan = await this.planEditable(planId, usuario);
    const item = (plan.items ?? []).find(i => i.id === itemId);
    if (!item) throw new NotFoundException('Producto no encontrado en el plan');
    if (dto.proveedorId) {
      const proveedor = await this.proveedorRepo.findOne({ where: { id: dto.proveedorId, escuela: { id: plan.escuela.id }, activo: true } });
      if (!proveedor) throw new BadRequestException('El proveedor no es de esta escuela o está inactivo');
    }
    if (dto.fechaCompraSugerida) {
      const asignacion = await this.asignacionDe(plan);
      if (dto.fechaCompraSugerida > asignacion.periodoFin) throw new BadRequestException('La fecha de compra queda después del periodo');
    }
    await this.itemRepo.update(item.id, {
      ...(dto.cantidadAComprar !== undefined && { cantidadAComprar: dto.cantidadAComprar }),
      ...(dto.precioUnitarioQ !== undefined && { precioUnitarioQ: dto.precioUnitarioQ }),
      ...(dto.proveedorId !== undefined && { proveedorId: dto.proveedorId }),
      ...(dto.fechaCompraSugerida !== undefined && { fechaCompraSugerida: dto.fechaCompraSugerida }),
    });
    await this.actualizarCosto(planId);
    return this.detalle(planId, usuario);
  }

  // ── Confirmar: todos los productos con precio y sin pasarse del monto asignado ──
  async confirmar(planId: string, usuario: Usuario) {
    const plan = await this.planEditable(planId, usuario);
    const asignacion = await this.asignacionDe(plan);
    const items = plan.items ?? [];
    if (!items.length) throw new BadRequestException('El plan no tiene productos');
    const sinPrecio = items.filter(i => i.precioUnitarioQ == null).length;
    if (sinPrecio) throw new BadRequestException(`Faltan precios en ${sinPrecio} producto(s)`);
    const costo = this.costo(items);
    if (costo > Number(asignacion.montoTotalQ)) {
      throw new BadRequestException(`El plan cuesta Q${costo.toFixed(2)} y el monto asignado es Q${Number(asignacion.montoTotalQ).toFixed(2)}`);
    }
    await this.planRepo.update(planId, { estado: EstadoPlan.APROBADO, costoEstimadoQ: costo });
    return this.detalle(planId, usuario);
  }

  // ── Detalle con semanas, indicador y alertas ──
  async detalle(planId: string, usuario: Usuario) {
    const plan = await this.planRepo.findOne({ where: { id: planId } });
    if (!plan) throw new NotFoundException('Plan no encontrado');
    await this.asegurarAcceso(plan.escuela.id, usuario);
    const asignacion = await this.asignacionDe(plan);
    const periodo = await this.periodoDe(asignacion);
    const dias = await this.diaRepo.find({ where: { plan: { id: planId } }, order: { fecha: 'ASC' } });
    const proveedores = await this.proveedorRepo.find({ where: { escuela: { id: plan.escuela.id }, activo: true }, order: { nombre: 'ASC' } });
    const renglones = await this.racionRepo.find({
      where: { menu: { id: asignacion.menu.id }, ...(plan.grupoBeneficiario && { grupoBeneficiario: plan.grupoBeneficiario }) },
    });

    const items = [...(plan.items ?? [])]
      .map(i => ({
        id: i.id,
        alimentoId: i.alimento.id,
        alimento: i.alimento.nombre,
        cantidad: Number(i.cantidadAComprar),
        unidad: i.unidad,
        precioUnitarioQ: i.precioUnitarioQ == null ? null : Number(i.precioUnitarioQ),
        fechaCompra: i.fechaCompraSugerida,
        frecuencia: i.frecuenciaCompra,
        origenCompra: i.origenCompra,
        observacion: i.observacionSugerencia,
        proveedorId: i.proveedorId,
        precioReferencia: {
          q: i.alimento.precioRefQ == null ? null : Number(i.alimento.precioRefQ),
          unidad: i.alimento.unidadInventario,
          fuente: i.alimento.precioRefFuente ?? null,
          fecha: i.alimento.precioRefFecha ?? null,
        },
      }))
      .sort((a, b) => (a.fechaCompra ?? '').localeCompare(b.fechaCompra ?? '') || a.alimento.localeCompare(b.alimento, 'es'))
      .map(i => ({
        ...i,
        subtotalQ: subtotal(i.cantidad, i.precioUnitarioQ),
        proveedor: proveedores.find(p => p.id === i.proveedorId)?.nombre ?? null,
        sugeridos: sugerirProveedores(i.alimento, proveedores, plan.escuela.municipio)
          .map(p => ({ id: p.id, nombre: p.nombre, acreditadoMaga: p.acreditadoMaga, municipio: p.municipio })),
      }));

    const montoTotalQ = Number(asignacion.montoTotalQ);
    const costoQ = this.costo(plan.items ?? []);
    const minimo = periodo?.minimoAgriculturaFamiliar ?? MINIMO_AF_POR_DEFECTO;
    const agriculturaFamiliar = indicadorAgriculturaFamiliar(items, minimo);
    const sinPrecio = items.filter(i => i.precioUnitarioQ == null).length;
    const alertas: string[] = [];
    if (sinPrecio) alertas.push(`${sinPrecio} producto(s) sin precio. Pon el precio de tu cotización.`);
    if (costoQ > montoTotalQ) alertas.push(`El plan cuesta Q${costoQ.toFixed(2)}, más que el monto asignado (Q${montoTotalQ.toFixed(2)}).`);
    if (agriculturaFamiliar.totalConPrecioQ > 0 && !agriculturaFamiliar.cumple) {
      alertas.push(`Agricultura familiar en ${agriculturaFamiliar.porcentaje} %; el mínimo es ${minimo} %.`);
    }
    if (asignacion.diasEfectivos && dias.length < asignacion.diasEfectivos) {
      alertas.push(`El plan tiene ${dias.length} días y el periodo tiene ${asignacion.diasEfectivos} días efectivos.`);
    }

    return {
      plan: {
        id: plan.id, estado: plan.estado, grupoBeneficiario: plan.grupoBeneficiario,
        numEstudiantes: plan.numEstudiantes, costoEstimadoQ: costoQ, generadoEn: plan.generadoEn,
        editable: EDITABLE.includes(plan.estado),
      },
      asignacion: {
        id: asignacion.id,
        escuela: { id: plan.escuela.id, nombre: plan.escuela.nombre, municipio: plan.escuela.municipio },
        menu: { id: asignacion.menu.id, nombre: asignacion.menu.nombre },
        montoTotalQ, periodoInicio: asignacion.periodoInicio, periodoFin: asignacion.periodoFin,
        diasEfectivos: asignacion.diasEfectivos,
      },
      opciones: ordenarOpciones(renglones.map(r => r.opcionCodigo)),
      dias: dias.map(d => ({ fecha: d.fecha, opcionCodigo: d.opcionCodigo })),
      items,
      semanas: resumenSemanas(dias, items, montoTotalQ),
      agriculturaFamiliar,
      proveedores: proveedores.map(p => ({ id: p.id, nombre: p.nombre, acreditadoMaga: p.acreditadoMaga, municipio: p.municipio })),
      alertas,
      notas: plan.notasOptimizacion,
    };
  }

  // ── Apoyo ──
  // Precio y proveedor que la OPF ya puso a cada alimento; se conservan al recalcular.
  private preferencias(plan: PlanCompra) {
    const preferencias = new Map<string, { precio: number | null; proveedorId: string | null }>();
    for (const item of plan.items ?? []) {
      preferencias.set(item.alimento.id, {
        precio: item.precioUnitarioQ == null ? null : Number(item.precioUnitarioQ),
        proveedorId: item.proveedorId,
      });
    }
    return preferencias;
  }

  private async planEditable(planId: string, usuario: Usuario) {
    const plan = await this.planRepo.findOne({ where: { id: planId } });
    if (!plan) throw new NotFoundException('Plan no encontrado');
    await this.asegurarAcceso(plan.escuela.id, usuario);
    if (!EDITABLE.includes(plan.estado)) throw new BadRequestException('El plan ya está confirmado');
    return plan;
  }

  private async asignacionDe(plan: PlanCompra) {
    const asignacion = await this.asignacionRepo.findOne({ where: { id: plan.asignacion.id } });
    if (!asignacion) throw new NotFoundException('Asignación no encontrada');
    return asignacion;
  }

  private periodoDe(asignacion: AsignacionPresupuesto) {
    return asignacion.periodoId ? this.periodoRepo.findOne({ where: { id: asignacion.periodoId } }) : Promise.resolve(null);
  }

  // Recetas del menú para un grupo de beneficiarios, enlazadas al catálogo.
  private async recetas(menuId: string, grupoPedido: string | null) {
    const todos = await this.racionRepo.find({ where: { menu: { id: menuId } } });
    if (!todos.length) throw new BadRequestException('El menú no tiene recetas capturadas; pide a la técnico que las cargue');
    const grupos = [...new Set(todos.map(r => r.grupoBeneficiario))];
    const grupo = grupoPedido ?? (grupos.length === 1 ? grupos[0] : null);
    if (!grupo) throw new BadRequestException(`El menú tiene recetas para varios grupos (${grupos.join(', ')}); elige uno`);
    if (!grupos.includes(grupo)) throw new BadRequestException('Ese grupo no está en el menú');
    const renglones = todos.filter(r => r.grupoBeneficiario === grupo);
    await vincularAlimentos(this.alimentoRepo, this.racionRepo, renglones);
    return { renglones, grupo };
  }

  private async calcularYGuardar(
    em: EntityManager,
    plan: PlanCompra,
    asignacion: AsignacionPresupuesto,
    dias: DiaPlan[],
    renglones: MenuRacionItem[],
    preferencias: Map<string, { precio: number | null; proveedorId: string | null }>,
  ): Promise<string> {
    const ids = [...new Set(renglones.map(r => r.alimentoId).filter(Boolean))];
    const alimentos = ids.length ? await em.find(Alimento, { where: { id: In(ids) } }) : [];
    const catalogo = new Map<string, AlimentoCatalogo>(alimentos.map(a => [a.id, {
      id: a.id, nombre: a.nombre, precioRefQ: a.precioRefQ == null ? null : Number(a.precioRefQ),
      unidadInventario: a.unidadInventario, tipoCompra: a.tipoCompra, origenCompra: a.origenCompra,
      diasVidaUtil: a.diasVidaUtil,
    }]));
    const existencias = await em.find(Inventario, { where: { escuela: { id: asignacion.escuela.id } } });
    const inventario = new Map(existencias.map(e => [e.alimento.id, Number(e.existenciaActual)]));

    const calculo = calcularCompras({
      dias,
      renglones: renglones.map(r => ({
        opcionCodigo: r.opcionCodigo, alimentoId: r.alimentoId ?? null, alimentoNombre: r.alimentoNombre,
        cantidad: Number(r.cantidad), unidad: r.unidad, porcionesReceta: r.porcionesReceta, origenCompra: r.origenCompra,
      })),
      estudiantes: plan.numEstudiantes,
      alimentos: catalogo,
      inventario,
    });

    const fechas = dias.map(d => d.fecha).sort();
    plan.semanaInicio = fechas[0] ?? asignacion.periodoInicio;
    plan.semanaFin = fechas[fechas.length - 1] ?? asignacion.periodoFin;
    plan.estado = EstadoPlan.BORRADOR;
    const notas: string[] = [];
    if (calculo.aCriterio.length) notas.push(`Al gusto (compra a criterio): ${calculo.aCriterio.join(', ')}.`);
    if (calculo.sinCatalogo.length) notas.push(`Sin enlazar al catálogo: ${calculo.sinCatalogo.join(', ')}.`);
    plan.notasOptimizacion = notas.join(' ') || null as any;
    const { items: _items, dias: _dias, ...datos } = plan;
    const guardado = await em.save(PlanCompra, datos as PlanCompra);

    await em.delete(ItemPlanCompra, { plan: { id: guardado.id } });
    await em.delete(PlanDia, { plan: { id: guardado.id } });
    await em.save(PlanDia, dias.map(d => em.create(PlanDia, { plan: { id: guardado.id } as PlanCompra, fecha: d.fecha, opcionCodigo: d.opcionCodigo })));
    const items = calculo.items.map(i => {
      const preferencia = preferencias.get(i.alimentoId);
      return em.create(ItemPlanCompra, {
        plan: { id: guardado.id } as PlanCompra,
        alimento: { id: i.alimentoId } as Alimento,
        cantidadAComprar: i.cantidad,
        unidad: i.unidad,
        precioUnitarioQ: (preferencia?.precio ?? i.precioUnitarioQ) as number,
        frecuenciaCompra: i.frecuencia,
        fechaCompraSugerida: i.fechaCompra,
        observacionSugerencia: i.observacion as string,
        proveedorId: preferencia?.proveedorId ?? null,
        origenCompra: i.origenCompra,
      });
    });
    if (items.length) await em.save(ItemPlanCompra, items);
    await em.update(PlanCompra, guardado.id, {
      costoEstimadoQ: Math.round(items.reduce((s, i) => s + (subtotal(Number(i.cantidadAComprar), i.precioUnitarioQ ?? null) ?? 0), 0) * 100) / 100,
    });
    return guardado.id;
  }

  private costo(items: ItemPlanCompra[]) {
    return Math.round(items.reduce((s, i) => s + (subtotal(Number(i.cantidadAComprar), i.precioUnitarioQ == null ? null : Number(i.precioUnitarioQ)) ?? 0), 0) * 100) / 100;
  }

  private async actualizarCosto(planId: string) {
    const items = await this.itemRepo.find({ where: { plan: { id: planId } } });
    await this.planRepo.update(planId, { costoEstimadoQ: this.costo(items) });
  }
}
