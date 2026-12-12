import {
    BadRequestException, ConflictException, Injectable, Logger, NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { Cuadre, EstadoCuadre, type PasoCuadre } from './cuadre.entity.js';
import { calcularCuadre, type DatosCuadre, type ResultadoCuadre } from './cuadre-calculo.js';
import { excelCuadre, nombreArchivo, pdfCuadre, pdfMural, q, fechaCorta } from './cuadre-archivos.js';
import { AsignacionPresupuesto, EstadoAsignacion } from '../compras/asignacion-presupuesto.entity.js';
import { CompraRealizada } from '../compras/compra-realizada.entity.js';
import { PlanCompra, EstadoPlan } from '../compras/plan-compra.entity.js';
import { Inventario } from '../inventario/inventario.entity.js';
import { Periodo } from '../planificacion/periodo.entity.js';
import { UsuarioEscuela } from '../escuelas/usuario-escuela.entity.js';
import { Usuario, RolUsuario } from '../users/usuario.entity.js';
import { asegurarAccesoEscuela, type UsuarioToken } from '../escuelas/acceso-escuela.js';
import { NotificacionesService } from '../notificaciones/notificaciones.service.js';
import { hoyGuatemala } from '../notificaciones/avisos.js';
import { CorreoService } from '../correo/correo.service.js';
import { origenesPermitidos } from '../config/env.js';

const MINIMO_AF_POR_DEFECTO = 50;
const EDITABLES = [EstadoCuadre.BORRADOR, EstadoCuadre.OBSERVADA];
const PLANES_CONFIRMADOS = [EstadoPlan.APROBADO, EstadoPlan.EJECUTADO];

export type TipoArchivo = 'pdf' | 'excel' | 'mural';

@Injectable()
export class CuadresService {
    private readonly logger = new Logger(CuadresService.name);

    constructor(
        @InjectRepository(Cuadre) private readonly cuadreRepo: Repository<Cuadre>,
        @InjectRepository(AsignacionPresupuesto) private readonly asigRepo: Repository<AsignacionPresupuesto>,
        @InjectRepository(CompraRealizada) private readonly compraRepo: Repository<CompraRealizada>,
        @InjectRepository(PlanCompra) private readonly planRepo: Repository<PlanCompra>,
        @InjectRepository(Inventario) private readonly invRepo: Repository<Inventario>,
        @InjectRepository(Periodo) private readonly periodoRepo: Repository<Periodo>,
        @InjectRepository(UsuarioEscuela) private readonly usuarioEscuela: Repository<UsuarioEscuela>,
        @InjectRepository(Usuario) private readonly usuarioRepo: Repository<Usuario>,
        private readonly dataSource: DataSource,
        private readonly avisos: NotificacionesService,
        private readonly correo: CorreoService,
        private readonly config: ConfigService,
    ) { }

    // ── Consultas ─────────────────────────────────────────────

    // Periodos de la escuela con su cuadre, si ya lo empezaron.
    async listarEscuela(escuelaId: string, usuario: UsuarioToken) {
        await asegurarAccesoEscuela(this.usuarioEscuela, escuelaId, usuario);
        const asignaciones = await this.asigRepo.find({
            where: { escuela: { id: escuelaId } },
            order: { periodoInicio: 'DESC' },
        });
        const cuadres = asignaciones.length
            ? await this.cuadreRepo.find({ where: { asignacion: { id: In(asignaciones.map(a => a.id)) } } })
            : [];
        const porAsignacion = new Map(cuadres.map(c => [c.asignacion.id, c]));
        return asignaciones.map(a => ({
            asignacionId: a.id,
            periodoInicio: a.periodoInicio,
            periodoFin: a.periodoFin,
            montoTotalQ: Number(a.montoTotalQ),
            estadoAsignacion: a.estado,
            cuadre: porAsignacion.has(a.id) ? this.resumen(porAsignacion.get(a.id)!) : null,
        }));
    }

    // La técnico ve los de todas las escuelas; los demás, los de sus escuelas.
    async listar(usuario: UsuarioToken, estado?: string) {
        if (estado && !Object.values(EstadoCuadre).includes(estado as EstadoCuadre)) {
            throw new BadRequestException('Estado no válido');
        }
        const qb = this.cuadreRepo.createQueryBuilder('c')
            .leftJoinAndSelect('c.escuela', 'e')
            .leftJoinAndSelect('c.asignacion', 'a')
            .orderBy('c.enviado_en', 'DESC', 'NULLS LAST')
            .addOrderBy('c.generado_en', 'DESC');
        if (estado) qb.andWhere('c.estado = :estado', { estado });
        if (usuario.rol !== RolUsuario.TECNICO) {
            qb.andWhere(
                'c.escuela_id IN (SELECT ue.escuela_id FROM usuarios_escuela ue WHERE ue.usuario_id = :uid AND ue.activo = TRUE)',
                { uid: usuario.sub },
            );
        }
        const lista = await qb.getMany();
        return lista.map(c => ({ ...this.resumen(c), escuela: { id: c.escuela.id, nombre: c.escuela.nombre, codigoMineduc: c.escuela.codigoMineduc } }));
    }

    async detalle(id: string, usuario: UsuarioToken) {
        const cuadre = await this.conAcceso(id, usuario);
        const resultado = await this.resultado(cuadre);
        return { ...this.resumen(cuadre), resultado, historial: cuadre.historial ?? [], observaciones: cuadre.observaciones };
    }

    async archivo(id: string, tipo: TipoArchivo, usuario: UsuarioToken) {
        const cuadre = await this.conAcceso(id, usuario);
        const resultado = await this.resultado(cuadre);
        const estado = await this.estadoArchivo(cuadre);
        if (tipo === 'excel') {
            return {
                nombre: nombreArchivo(resultado, 'cuadre', 'xlsx'),
                tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                contenido: excelCuadre(resultado, estado),
            };
        }
        if (tipo === 'mural') {
            return { nombre: nombreArchivo(resultado, 'mural', 'pdf'), tipo: 'application/pdf', contenido: await pdfMural(resultado) };
        }
        return { nombre: nombreArchivo(resultado, 'cuadre', 'pdf'), tipo: 'application/pdf', contenido: await pdfCuadre(resultado, estado) };
    }

    // ── Flujo ─────────────────────────────────────────────────

    // La OPF empieza el cuadre del periodo. Si ya existe, devuelve el mismo.
    async generar(asignacionId: string, usuario: UsuarioToken) {
        const asig = await this.asigRepo.findOne({ where: { id: asignacionId } });
        if (!asig) throw new NotFoundException('Asignación no encontrada');
        await asegurarAccesoEscuela(this.usuarioEscuela, asig.escuela?.id, usuario);

        const existe = await this.cuadreRepo.findOne({ where: { asignacion: { id: asignacionId } } });
        if (existe) return this.detalle(existe.id, usuario);

        const resultado = calcularCuadre(await this.recolectar(asig));
        const nuevo = this.cuadreRepo.create({
            escuela: { id: asig.escuela.id } as any,
            asignacion: { id: asig.id } as any,
            generadoPor: { id: usuario.sub } as any,
            periodoInicio: asig.periodoInicio,
            periodoFin: asig.periodoFin,
            totalAsignadoQ: resultado.totales.asignadoQ,
            totalGastadoQ: resultado.totales.gastadoQ,
            historial: [await this.paso(EstadoCuadre.BORRADOR, usuario)],
        });
        try {
            const guardado = await this.cuadreRepo.save(nuevo);
            return this.detalle(guardado.id, usuario);
        } catch (e: unknown) {
            // Dos personas lo empezaron al mismo tiempo: la columna asignacion_id es única.
            if ((e as { code?: string }).code === '23505') {
                const otro = await this.cuadreRepo.findOne({ where: { asignacion: { id: asignacionId } } });
                if (otro) return this.detalle(otro.id, usuario);
            }
            throw e;
        }
    }

    // El director aprueba el cierre: se congela el cuadre, se cierra el periodo y se manda a la técnico.
    async cerrar(id: string, usuario: UsuarioToken) {
        const cuadre = await this.conAcceso(id, usuario);
        if (!EDITABLES.includes(cuadre.estado)) {
            throw new BadRequestException('Este cuadre ya se cerró');
        }
        const resultado = calcularCuadre(await this.recolectar(cuadre.asignacion));
        if (resultado.bloqueos.length) throw new BadRequestException(resultado.bloqueos.join(' '));

        const paso = await this.paso(EstadoCuadre.ENVIADA, usuario);
        const ahora = new Date();
        await this.dataSource.transaction(async manager => {
            const r = await manager.createQueryBuilder().update(Cuadre)
                .set({
                    estado: EstadoCuadre.ENVIADA,
                    detalle: resultado as any,
                    totalAsignadoQ: resultado.totales.asignadoQ,
                    totalGastadoQ: resultado.totales.gastadoQ,
                    enviadoEn: ahora,
                    cerradoPor: usuario.sub,
                    historial: () => `historial || :paso::jsonb`,
                })
                .setParameter('paso', JSON.stringify([paso]))
                .where('id = :id AND estado IN (:...editables)', { id, editables: EDITABLES })
                .execute();
            if (!r.affected) throw new ConflictException('Alguien más cambió este cuadre; recarga la página');
            await manager.update(AsignacionPresupuesto, { id: cuadre.asignacion.id }, { estado: EstadoAsignacion.CERRADA });
        });

        const escuela = cuadre.escuela;
        await this.avisos.avisarEscuela({
            clave: `cuadre:${id}:enviado:${ahora.getTime()}`,
            tipo: 'cuadre_enviado',
            escuelaId: escuela.id,
            destino: 'revisores',
            titulo: `Cuadre de ${escuela.nombre} por revisar`,
            mensaje: `${paso.nombre} cerró el cuadre del ${fechaCorta(cuadre.periodoInicio)} al ${fechaCorta(cuadre.periodoFin)}. Gastado ${q(resultado.totales.gastadoQ)}, saldo ${q(resultado.totales.saldoQ)}.`,
            enlace: '/cuadre',
        }, usuario.sub);

        const correos = await this.enviarATecnicos(cuadre, resultado, paso.nombre, ahora);
        const mensaje = correos > 0
            ? 'Cuadre cerrado y enviado a la técnico, con el PDF y el Excel por correo'
            : 'Cuadre cerrado y enviado a la técnico en el sistema; el correo no salió';
        return { ok: true, mensaje, data: await this.detalle(id, usuario) };
    }

    async aprobar(id: string, usuario: UsuarioToken) {
        const cuadre = await this.conAcceso(id, usuario);
        if (cuadre.estado !== EstadoCuadre.ENVIADA) throw new BadRequestException('Solo se puede aprobar un cuadre enviado');
        const paso = await this.paso(EstadoCuadre.APROBADA, usuario);
        await this.cambiarEstado(cuadre, EstadoCuadre.APROBADA, paso, EstadoAsignacion.AUDITADA, {
            revisadoPor: usuario.sub, revisadoEn: new Date(),
        });
        await this.avisos.avisarEscuela({
            clave: `cuadre:${id}:aprobado:${Date.now()}`,
            tipo: 'cuadre_aprobado',
            escuelaId: cuadre.escuela.id,
            destino: 'opf',
            titulo: `La técnico recibió el cuadre de ${cuadre.escuela.nombre}`,
            mensaje: `El cuadre del ${fechaCorta(cuadre.periodoInicio)} al ${fechaCorta(cuadre.periodoFin)} quedó aprobado.`,
            enlace: '/cuadre',
        });
        return { ok: true, mensaje: 'Cuadre aprobado', data: await this.detalle(id, usuario) };
    }

    // La técnico lo devuelve: el periodo se abre otra vez para que la OPF corrija.
    async observar(id: string, observaciones: string, usuario: UsuarioToken) {
        const cuadre = await this.conAcceso(id, usuario);
        if (cuadre.estado !== EstadoCuadre.ENVIADA) throw new BadRequestException('Solo se puede observar un cuadre enviado');
        const texto = observaciones.trim();
        const paso = { ...(await this.paso(EstadoCuadre.OBSERVADA, usuario)), observaciones: texto };
        await this.cambiarEstado(cuadre, EstadoCuadre.OBSERVADA, paso, EstadoAsignacion.ACTIVA, {
            observaciones: texto, revisadoPor: usuario.sub, revisadoEn: new Date(),
        });
        await this.avisos.avisarEscuela({
            clave: `cuadre:${id}:observado:${Date.now()}`,
            tipo: 'cuadre_observado',
            escuelaId: cuadre.escuela.id,
            destino: 'opf',
            titulo: `La técnico devolvió el cuadre de ${cuadre.escuela.nombre}`,
            mensaje: `Observaciones: ${texto}`,
            enlace: '/cuadre',
        });
        return { ok: true, mensaje: 'Cuadre devuelto a la escuela con tus observaciones', data: await this.detalle(id, usuario) };
    }

    // ── Interno ───────────────────────────────────────────────

    private async conAcceso(id: string, usuario: UsuarioToken): Promise<Cuadre> {
        const cuadre = await this.cuadreRepo.findOne({ where: { id } });
        if (!cuadre) throw new NotFoundException('Cuadre no encontrado');
        await asegurarAccesoEscuela(this.usuarioEscuela, cuadre.escuela?.id, usuario);
        return cuadre;
    }

    // Abierto: se calcula con los datos de hoy. Cerrado: lo que se congeló al cerrarlo.
    private async resultado(cuadre: Cuadre): Promise<ResultadoCuadre> {
        if (!EDITABLES.includes(cuadre.estado) && cuadre.detalle) return cuadre.detalle;
        const resultado = calcularCuadre(await this.recolectar(cuadre.asignacion));
        if (Number(cuadre.totalGastadoQ) !== resultado.totales.gastadoQ) {
            await this.cuadreRepo.update(
                { id: cuadre.id, estado: In(EDITABLES) },
                { totalGastadoQ: resultado.totales.gastadoQ, totalAsignadoQ: resultado.totales.asignadoQ },
            );
            cuadre.totalGastadoQ = resultado.totales.gastadoQ;
        }
        return resultado;
    }

    async recolectar(asig: AsignacionPresupuesto): Promise<DatosCuadre> {
        const [compras, planes, inventario, periodo] = await Promise.all([
            this.compraRepo.find({ where: { plan: { asignacion: { id: asig.id } } } }),
            this.planRepo.find({ where: { asignacion: { id: asig.id }, estado: In(PLANES_CONFIRMADOS) } }),
            this.invRepo.find({ where: { escuela: { id: asig.escuela.id } } }),
            asig.periodoId ? this.periodoRepo.findOne({ where: { id: asig.periodoId } }) : Promise.resolve(null),
        ]);
        const e = asig.escuela;
        return {
            escuela: {
                nombre: e.nombre, codigoMineduc: e.codigoMineduc, municipio: e.municipio,
                departamento: e.departamento, matriculaActual: e.matriculaActual,
            },
            asignacion: {
                montoTotalQ: Number(asig.montoTotalQ),
                periodoInicio: String(asig.periodoInicio),
                periodoFin: String(asig.periodoFin),
                inscritos: asig.inscritos,
                diasEfectivos: asig.diasEfectivos,
            },
            compras: compras.map(c => ({
                id: c.id,
                fecha: String(c.fechaCompra),
                estado: c.estado,
                totalQ: Number(c.totalGastadoQ),
                numeroFactura: c.numeroFactura ?? null,
                autorizacionFel: c.autorizacionFel,
                facturaAdjunta: Boolean(c.facturaTamanoBytes),
                recibida: Boolean(c.recibidoEn),
                proveedor: c.proveedor
                    ? { id: c.proveedor.id, nombre: c.proveedor.nombre, nit: c.proveedor.nit ?? null, acreditadoMaga: c.proveedor.acreditadoMaga }
                    : null,
                items: (c.items ?? []).map(i => ({
                    alimentoId: i.alimento?.id ?? '',
                    alimento: i.alimento?.nombre ?? 'Alimento',
                    cantidad: Number(i.cantidadComprada),
                    unidad: i.unidad,
                    subtotalQ: Number(i.subtotalQ ?? Number(i.cantidadComprada) * Number(i.precioUnitarioQ)),
                })),
            })),
            plan: planes.flatMap(p => (p.items ?? []).map(i => ({
                alimentoId: i.alimento?.id ?? '',
                alimento: i.alimento?.nombre ?? 'Alimento',
                cantidad: Number(i.cantidadAComprar),
                unidad: i.unidad,
                subtotalQ: i.subtotalQ == null ? null : Number(i.subtotalQ),
            }))),
            inventario: inventario.map(i => ({
                alimento: i.alimento?.nombre ?? 'Alimento',
                existencia: Number(i.existenciaActual),
                unidad: i.alimento?.unidadInventario ?? '',
            })),
            minimoAgriculturaFamiliar: periodo?.minimoAgriculturaFamiliar ?? MINIMO_AF_POR_DEFECTO,
            hoy: hoyGuatemala(),
            generadoEn: new Date().toISOString(),
        };
    }

    private resumen(c: Cuadre) {
        return {
            id: c.id,
            asignacionId: c.asignacion?.id,
            estado: c.estado,
            periodoInicio: c.periodoInicio,
            periodoFin: c.periodoFin,
            totalAsignadoQ: Number(c.totalAsignadoQ),
            totalGastadoQ: Number(c.totalGastadoQ),
            saldoQ: Math.round((Number(c.totalAsignadoQ) - Number(c.totalGastadoQ)) * 100) / 100,
            generadoEn: c.generadoEn,
            enviadoEn: c.enviadoEn,
            revisadoEn: c.revisadoEn,
        };
    }

    private async paso(estado: EstadoCuadre, usuario: UsuarioToken): Promise<PasoCuadre> {
        const u = await this.usuarioRepo.findOne({ where: { id: usuario.sub } });
        return { estado, usuarioId: usuario.sub, nombre: u?.nombreCompleto || u?.username || 'Usuario', en: new Date().toISOString() };
    }

    private async estadoArchivo(cuadre: Cuadre) {
        const cerro = cuadre.cerradoPor
            ? [...(cuadre.historial ?? [])].reverse().find(p => p.estado === EstadoCuadre.ENVIADA)?.nombre ?? null
            : null;
        return { estado: cuadre.estado, cerradoPor: cerro, enviadoEn: cuadre.enviadoEn };
    }

    private async cambiarEstado(
        cuadre: Cuadre, estado: EstadoCuadre, paso: PasoCuadre, estadoAsignacion: EstadoAsignacion,
        extra: Partial<Pick<Cuadre, 'observaciones' | 'revisadoPor' | 'revisadoEn'>>,
    ) {
        await this.dataSource.transaction(async manager => {
            const r = await manager.createQueryBuilder().update(Cuadre)
                .set({ ...extra, estado, historial: () => `historial || :paso::jsonb` })
                .setParameter('paso', JSON.stringify([paso]))
                .where('id = :id AND estado = :actual', { id: cuadre.id, actual: cuadre.estado })
                .execute();
            if (!r.affected) throw new ConflictException('Alguien más cambió este cuadre; recarga la página');
            await manager.update(AsignacionPresupuesto, { id: cuadre.asignacion.id }, { estado: estadoAsignacion });
        });
    }

    // El cuadre y sus soportes van a la técnico por correo (PDF, Excel y mural). Un correo que falla no deshace el cierre.
    private async enviarATecnicos(cuadre: Cuadre, resultado: ResultadoCuadre, cerro: string, enviadoEn: Date): Promise<number> {
        if (!this.correo.habilitado) {
            this.logger.warn('Cuadre cerrado sin correo: Brevo no está configurado');
            return 0;
        }
        const tecnicos = await this.usuarioRepo.find({ where: { rol: RolUsuario.TECNICO, activo: true } });
        const conCorreo = tecnicos.filter(t => t.correo);
        if (!conCorreo.length) return 0;

        const estado = { estado: EstadoCuadre.ENVIADA, cerradoPor: cerro, enviadoEn };
        let adjuntos: { nombre: string; contenido: Buffer }[];
        try {
            adjuntos = [
                { nombre: nombreArchivo(resultado, 'cuadre', 'pdf'), contenido: await pdfCuadre(resultado, estado) },
                { nombre: nombreArchivo(resultado, 'cuadre', 'xlsx'), contenido: excelCuadre(resultado, estado) },
                { nombre: nombreArchivo(resultado, 'mural', 'pdf'), contenido: await pdfMural(resultado) },
            ];
        } catch (e: unknown) {
            this.logger.error(`No se pudieron armar los archivos del cuadre ${cuadre.id}: ${String(e)}`);
            return 0;
        }

        const frontend = origenesPermitidos(this.config.get('FRONTEND_URL'))[0];
        const t = resultado.totales;
        let enviados = 0;
        for (const tecnico of conCorreo) {
            const ok = await this.correo.enviar({
                para: tecnico.correo!,
                asunto: `Cuadre de ${cuadre.escuela.nombre}: ${fechaCorta(cuadre.periodoInicio)} al ${fechaCorta(cuadre.periodoFin)}`,
                texto: [
                    `Hola ${tecnico.nombreCompleto || tecnico.username}:`,
                    '',
                    `${cerro} cerró el cuadre de ${cuadre.escuela.nombre} (código ${cuadre.escuela.codigoMineduc}) del ${fechaCorta(cuadre.periodoInicio)} al ${fechaCorta(cuadre.periodoFin)}.`,
                    '',
                    `Asignado: ${q(t.asignadoQ)}`,
                    `Gastado: ${q(t.gastadoQ)}`,
                    `Saldo: ${q(t.saldoQ)}`,
                    `Agricultura familiar: ${resultado.agriculturaFamiliar.porcentaje} %`,
                    '',
                    'Van adjuntos el cuadre en PDF y en Excel, y el mural de transparencia.',
                    frontend ? `Puedes aprobarlo o devolverlo con observaciones en ${frontend}/cuadre` : 'Puedes aprobarlo o devolverlo con observaciones en SIPAE.',
                ].join('\n'),
                adjuntos,
            });
            if (ok) enviados++;
        }
        return enviados;
    }
}
