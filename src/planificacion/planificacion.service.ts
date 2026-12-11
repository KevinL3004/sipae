import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { Periodo } from './periodo.entity.js';
import { MontoNivel } from './monto-nivel.entity.js';
import { CreatePeriodoDto, UpdatePeriodoDto } from './dto/periodo.dto.js';
import { ConfirmarAsignacionDto, SugerenciaEscuelasQuery } from './dto/asignacion.dto.js';
import { inscritosEnNiveles, montoAsignacion, sugerirEscuelas } from './presupuesto.js';
import { esNivel } from '../common/niveles.js';
import { Escuela } from '../escuelas/escuela.entity.js';
import { TecnicoMineduc } from '../escuelas/tecnico-mineduc.entity.js';
import { MenuOficial, EstadoMenu } from '../menus/menu-oficial.entity.js';
import { MenuDistribucion } from '../menus/menu-distribucion.entity.js';
import { AsignacionPresupuesto } from '../compras/asignacion-presupuesto.entity.js';

@Injectable()
export class PlanificacionService {
  constructor(
    @InjectRepository(Periodo) private readonly periodoRepo: Repository<Periodo>,
    @InjectRepository(MontoNivel) private readonly montoRepo: Repository<MontoNivel>,
    @InjectRepository(Escuela) private readonly escuelaRepo: Repository<Escuela>,
    @InjectRepository(MenuOficial) private readonly menuRepo: Repository<MenuOficial>,
    @InjectRepository(AsignacionPresupuesto) private readonly asignacionRepo: Repository<AsignacionPresupuesto>,
    @InjectRepository(TecnicoMineduc) private readonly tecnicoRepo: Repository<TecnicoMineduc>,
    private readonly dataSource: DataSource,
  ) {}

  // ── Periodos ───────────────────────────────────────────
  listarPeriodos() {
    return this.periodoRepo.find({ order: { fechaInicio: 'DESC' } });
  }

  async crearPeriodo(dto: CreatePeriodoDto, usuarioId: string) {
    validarFechas(dto.fechaInicio, dto.fechaFin);
    return this.periodoRepo.save(this.periodoRepo.create({ ...dto, creadoPor: usuarioId }));
  }

  async actualizarPeriodo(id: string, dto: UpdatePeriodoDto) {
    const periodo = await this.buscarPeriodo(id);
    validarFechas(dto.fechaInicio ?? periodo.fechaInicio, dto.fechaFin ?? periodo.fechaFin);
    Object.assign(periodo, dto);
    return this.periodoRepo.save(periodo);
  }

  private async buscarPeriodo(id: string) {
    const periodo = await this.periodoRepo.findOne({ where: { id } });
    if (!periodo) throw new NotFoundException('Periodo no encontrado');
    return periodo;
  }

  // ── Montos por nivel ───────────────────────────────────
  listarMontos() {
    return this.montoRepo.find({ order: { nivel: 'ASC' } });
  }

  async actualizarMonto(nivel: string, montoDiarioQ: number) {
    if (!esNivel(nivel)) throw new BadRequestException('Nivel no válido');
    await this.montoRepo.save({ nivel, montoDiarioQ: montoDiarioQ.toFixed(2) });
    return this.montoRepo.findOne({ where: { nivel } });
  }

  private async mapaMontos(): Promise<Record<string, number>> {
    const filas = await this.montoRepo.find();
    return Object.fromEntries(filas.map(f => [f.nivel, Number(f.montoDiarioQ)]));
  }

  // ── Sugerencia y confirmación de escuelas ──────────────
  private async datosBase(menuId: string, periodoId: string) {
    const menu = await this.menuRepo.findOne({ where: { id: menuId } });
    if (!menu) throw new NotFoundException('Menú no encontrado');
    const niveles = (menu.niveles ?? []).filter(esNivel);
    if (!niveles.length) {
      throw new BadRequestException('Indica en el menú qué niveles cubre antes de sugerir escuelas');
    }
    const periodo = await this.buscarPeriodo(periodoId);
    return { menu, niveles, periodo, montos: await this.mapaMontos() };
  }

  async sugerir(q: SugerenciaEscuelasQuery) {
    const { menu, niveles, periodo, montos } = await this.datosBase(q.menuId, q.periodoId);
    const renglones = q.renglones ? q.renglones.split(',') : [];
    const escuelas = await this.escuelaRepo.find({ where: { activa: true } });
    const { sugeridas, incompletas } = sugerirEscuelas(
      escuelas,
      { renglones, departamento: menu.departamento || null, niveles },
      montos,
      periodo.diasEfectivos,
    );
    const yaAsignadas = await this.asignacionRepo.find({
      where: { menu: { id: menu.id }, periodoInicio: periodo.fechaInicio },
      relations: { escuela: true },
    });
    const asignadas = new Set(yaAsignadas.map(a => a.escuela.id));
    const resumen = (e: Escuela | { id: string; nombre: string; codigoMineduc: string; municipio: string; departamento: string; renglon: string | null }) => ({
      id: e.id, nombre: e.nombre, codigoMineduc: e.codigoMineduc,
      municipio: e.municipio, departamento: e.departamento, renglon: e.renglon,
    });
    return {
      criterios: { renglones, departamento: menu.departamento || null, niveles, diasEfectivos: periodo.diasEfectivos, montos },
      sugeridas: sugeridas.map(s => ({
        escuela: resumen(s.escuela), inscritos: s.inscritos, montoQ: s.montoQ, yaAsignada: asignadas.has(s.escuela.id),
      })),
      incompletas: incompletas.map(i => ({ escuela: resumen(i.escuela), falta: i.falta })),
    };
  }

  async confirmar(dto: ConfirmarAsignacionDto, usuarioId: string) {
    const { menu, niveles, periodo, montos } = await this.datosBase(dto.menuId, dto.periodoId);
    if (menu.estado !== EstadoMenu.PUBLICADO && menu.estado !== EstadoMenu.VIGENTE) {
      throw new BadRequestException('Publica el menú antes de asignarlo a escuelas');
    }
    const tecnico = await this.tecnicoRepo.findOne({ where: { usuario: { id: usuarioId } } });
    if (!tecnico) throw new NotFoundException('No existe un técnico asociado a este usuario');
    const escuelas = await this.escuelaRepo.find({ where: { id: In(dto.escuelaIds), activa: true } });
    if (escuelas.length !== dto.escuelaIds.length) throw new NotFoundException('Una o más escuelas no existen o están inactivas');

    return this.dataSource.transaction(async (em) => {
      const existentes = await em.find(AsignacionPresupuesto, {
        where: { menu: { id: menu.id }, periodoInicio: periodo.fechaInicio, escuela: { id: In(dto.escuelaIds) } },
        relations: { escuela: true },
      });
      const yaAsignadas = new Set(existentes.map(a => a.escuela.id));
      const distribuidas = new Set((await em.find(MenuDistribucion, {
        where: { menu: { id: menu.id }, escuela: { id: In(dto.escuelaIds) } },
      })).map(d => d.escuela.id));

      const omitidas: { escuelaId: string; nombre: string; motivo: string }[] = [];
      let creadas = 0;
      let totalQ = 0;
      for (const escuela of escuelas) {
        if (yaAsignadas.has(escuela.id)) {
          omitidas.push({ escuelaId: escuela.id, nombre: escuela.nombre, motivo: 'Ya estaba asignada en este periodo' });
          continue;
        }
        const inscritos = inscritosEnNiveles(escuela.matriculaNiveles, niveles);
        const montoQ = montoAsignacion(escuela.matriculaNiveles, niveles, montos, periodo.diasEfectivos);
        if (inscritos <= 0 || montoQ <= 0) {
          omitidas.push({ escuelaId: escuela.id, nombre: escuela.nombre, motivo: 'No tiene inscritos en los niveles del menú' });
          continue;
        }
        await em.save(em.create(AsignacionPresupuesto, {
          escuela: { id: escuela.id } as Escuela,
          menu: { id: menu.id } as MenuOficial,
          tecnico: { id: tecnico.id } as TecnicoMineduc,
          montoTotalQ: montoQ,
          periodoInicio: periodo.fechaInicio,
          periodoFin: periodo.fechaFin,
          periodoId: periodo.id,
          inscritos,
          diasEfectivos: periodo.diasEfectivos,
        }));
        if (!distribuidas.has(escuela.id)) {
          await em.save(em.create(MenuDistribucion, {
            menu: { id: menu.id },
            escuela: { id: escuela.id } as Escuela,
            distribuidoPor: { id: usuarioId } as any,
          }));
        }
        creadas += 1;
        totalQ += montoQ;
      }
      return {
        ok: true,
        mensaje: creadas ? `Se asignó el menú a ${creadas} escuela(s)` : 'No se creó ninguna asignación',
        data: { creadas, totalQ: Math.round(totalQ * 100) / 100, omitidas },
      };
    });
  }

  listarAsignaciones(periodoId: string) {
    return this.asignacionRepo.find({
      where: { periodoId },
      relations: { escuela: true, menu: true },
      order: { asignadoEn: 'DESC' },
    });
  }
}

function validarFechas(inicio: string, fin: string) {
  if (fin < inicio) throw new BadRequestException('La fecha final debe ser igual o posterior a la inicial');
}
