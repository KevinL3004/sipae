import { BadRequestException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { AsignacionPresupuesto, EstadoAsignacion } from './asignacion-presupuesto.entity.js';
import { Proveedor } from './proveedor.entity.js';
import { PlanCompra, EstadoPlan } from './plan-compra.entity.js';
import { CompraRealizada, EstadoCompra } from './compra-realizada.entity.js';
import { ItemCompra } from './item-compra.entity.js';
import { CreateProveedorDto } from './dto/create-proveedor.dto.js';
import { CreateCompraDto, RechazarCompraDto, RecepcionCompraDto } from './dto/create-compra.dto.js';
import { UsuarioEscuela } from '../escuelas/usuario-escuela.entity.js';
import { asegurarAccesoEscuela, type UsuarioToken } from '../escuelas/acceso-escuela.js';
import { Alimento } from '../menus/alimento.entity.js';
import { Inventario } from '../inventario/inventario.entity.js';
import { MovimientoInventario, TipoMovimiento } from '../inventario/movimiento-inventario.entity.js';
import { FacturaFelInvalida, emparejarAlimento, leerFacturaFel } from './factura-fel.js';
import { cantidadEnInventario, tipoArchivoFactura } from './reglas-compra.js';
import { NotificacionesService } from '../notificaciones/notificaciones.service.js';
import { fechaLarga, quetzales } from '../notificaciones/avisos.js';

const PLANES_PARA_COMPRAR = [EstadoPlan.APROBADO, EstadoPlan.EJECUTADO];
const redondear2 = (n: number) => Math.round(n * 100) / 100;

@Injectable()
export class ComprasService {
    constructor(
        @InjectRepository(AsignacionPresupuesto)
        private readonly asigRepo: Repository<AsignacionPresupuesto>,
        @InjectRepository(Proveedor)
        private readonly provRepo: Repository<Proveedor>,
        @InjectRepository(PlanCompra)
        private readonly planRepo: Repository<PlanCompra>,
        @InjectRepository(CompraRealizada)
        private readonly compraRepo: Repository<CompraRealizada>,
        @InjectRepository(UsuarioEscuela)
        private readonly usuarioEscuelaRepo: Repository<UsuarioEscuela>,
        @InjectRepository(Alimento)
        private readonly alimentoRepo: Repository<Alimento>,
        private readonly dataSource: DataSource,
        @Optional() private readonly avisos?: NotificacionesService,
    ) { }

    private acceso(escuelaId: string | null | undefined, usuario: UsuarioToken) {
        return asegurarAccesoEscuela(this.usuarioEscuelaRepo, escuelaId, usuario);
    }

    // Carga la compra y revisa que la persona tenga acceso a su escuela.
    private async compraConAcceso(id: string, usuario: UsuarioToken): Promise<CompraRealizada> {
        const compra = await this.compraRepo.findOne({
            where: { id },
            relations: { usuario: true, recibidoPor: true, revisadoPor: true },
        });
        if (!compra) throw new NotFoundException('Compra no encontrada');
        await this.acceso(compra.plan?.escuela?.id, usuario);
        return compra;
    }

    // ── Factura FEL (XML de la SAT) ──────────────────────────
    // Propone los datos de la compra a partir del XML. No guarda nada.
    async leerFacturaFel(escuelaId: string, xml: string, usuario: UsuarioToken) {
        await this.acceso(escuelaId, usuario);
        let factura;
        try {
            factura = leerFacturaFel(xml);
        } catch (error) {
            if (error instanceof FacturaFelInvalida) throw new BadRequestException(error.message);
            throw error;
        }
        if (factura.moneda !== 'GTQ') throw new BadRequestException('La factura no está en quetzales');

        const nitLimpio = (nit: string | null | undefined) => (nit ?? '').replace(/[-\s]/g, '').toUpperCase();
        const nombreLimpio = (n: string) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
        const proveedores = await this.provRepo.find({ where: { escuela: { id: escuelaId }, activo: true } });
        const proveedor = (factura.vendedor.nit && proveedores.find(p => nitLimpio(p.nit) === factura.vendedor.nit))
            || proveedores.find(p => nombreLimpio(p.nombre) === nombreLimpio(factura.vendedor.nombre))
            || null;
        const alimentos = await this.alimentoRepo.find({ select: { id: true, nombre: true } });
        const items = factura.items.map(item => ({ ...item, alimentoId: emparejarAlimento(item.descripcion, alimentos) }));

        const faltan: string[] = [];
        if (!proveedor) faltan.push('Proveedor');
        const sinAlimento = items.filter(i => !i.alimentoId).length;
        if (sinAlimento) faltan.push(sinAlimento === 1 ? 'El alimento de 1 renglón' : `El alimento de ${sinAlimento} renglones`);
        faltan.push('Plan de compra');

        return {
            numeroFactura: factura.serie && factura.numero ? `${factura.serie}-${factura.numero}` : null,
            autorizacion: factura.autorizacion,
            tipo: factura.tipo,
            fechaCompra: factura.fecha,
            totalGastadoQ: factura.totalQ,
            proveedorId: proveedor?.id ?? null,
            vendedor: factura.vendedor,
            items,
            faltan,
        };
    }

    // ── Asignaciones ─────────────────────────────────────────
    async getAsignaciones(escuelaId: string, usuario: UsuarioToken) {
        await this.acceso(escuelaId, usuario);
        return this.asigRepo.find({
            where: { escuela: { id: escuelaId } },
            order: { asignadoEn: 'DESC' },
        });
    }

    // La asignación abierta del periodo de hoy; si ninguno incluye hoy, la más reciente abierta.
    async getAsignacionActiva(escuelaId: string, usuario: UsuarioToken) {
        await this.acceso(escuelaId, usuario);
        const abiertas = await this.asigRepo.find({
            where: { escuela: { id: escuelaId }, estado: In([EstadoAsignacion.PENDIENTE, EstadoAsignacion.ACTIVA]) },
            order: { periodoInicio: 'DESC' },
        });
        const hoy = new Date().toISOString().slice(0, 10);
        return abiertas.find(a => String(a.periodoInicio) <= hoy && hoy <= String(a.periodoFin)) ?? abiertas[0] ?? null;
    }

    async cerrarAsignacion(id: string) {
        const asignacion = await this.asigRepo.findOne({ where: { id } });
        if (!asignacion) throw new NotFoundException('Asignación no encontrada');
        await this.asigRepo.update(id, { estado: EstadoAsignacion.CERRADA });
        return { ok: true, mensaje: 'Asignación cerrada correctamente' };
    }

    // ── Proveedores ───────────────────────────────────────────
    async getProveedores(escuelaId: string, usuario: UsuarioToken) {
        await this.acceso(escuelaId, usuario);
        return this.provRepo.find({
            where: { escuela: { id: escuelaId }, activo: true },
            order: { nombre: 'ASC' },
        });
    }

    async crearProveedor(dto: CreateProveedorDto, usuario: UsuarioToken) {
        await this.acceso(dto.escuelaId, usuario);
        const { escuelaId, ...datos } = dto;
        const nit = datos.nit?.replace(/[-\s]/g, '').toUpperCase() || undefined;
        if (nit && !/^[0-9]{1,12}[0-9K]$/.test(nit)) throw new BadRequestException('El NIT no es válido');
        return this.provRepo.save(this.provRepo.create({ ...datos, nit, escuela: { id: escuelaId } as any }));
    }

    async toggleProveedor(id: string, usuario: UsuarioToken) {
        const prov = await this.provRepo.findOne({ where: { id }, relations: { escuela: true } });
        if (!prov) throw new NotFoundException('Proveedor no encontrado');
        await this.acceso(prov.escuela?.id, usuario);
        await this.provRepo.update(id, { activo: !prov.activo });
        return { ok: true, activo: !prov.activo };
    }

    // ── Planes listos para comprar (los confirma la OPF en /planes) ──
    async getPlanes(escuelaId: string, usuario: UsuarioToken) {
        await this.acceso(escuelaId, usuario);
        return this.planRepo.find({
            where: { escuela: { id: escuelaId }, estado: In(PLANES_PARA_COMPRAR) },
            order: { semanaInicio: 'DESC' },
        });
    }

    // ── Compras realizadas ────────────────────────────────────
    async getCompras(escuelaId: string, usuario: UsuarioToken) {
        await this.acceso(escuelaId, usuario);
        const compras = await this.compraRepo.find({
            where: { plan: { escuela: { id: escuelaId } } },
            relations: { usuario: true, recibidoPor: true, revisadoPor: true },
            order: { registradoEn: 'DESC' },
        });
        return compras.map(c => this.vista(c));
    }

    // Lo que el frontend necesita; nunca el contenido de la factura ni datos de la cuenta.
    private vista(c: CompraRealizada) {
        const { facturaContenido: _contenido, imagenFactura: _ruta, usuario, recibidoPor, revisadoPor, ...resto } = c;
        const nombre = (u?: { nombreCompleto?: string; username?: string } | null) => u ? (u.nombreCompleto || u.username) : null;
        return {
            ...resto,
            facturaAdjunta: Boolean(c.facturaTamanoBytes),
            registradoPorId: usuario?.id ?? null,
            registradoPor: nombre(usuario as any),
            recibidoPor: nombre(recibidoPor as any),
            revisadoPor: nombre(revisadoPor as any),
        };
    }

    async registrarCompra(dto: CreateCompraDto, usuario: UsuarioToken) {
        const plan = await this.planRepo.findOne({ where: { id: dto.planId } });
        if (!plan) throw new NotFoundException('Plan de compra no encontrado');
        await this.acceso(plan.escuela?.id, usuario);
        if (!PLANES_PARA_COMPRAR.includes(plan.estado)) {
            throw new BadRequestException('Confirma el plan de compra antes de registrar compras');
        }
        if ([EstadoAsignacion.CERRADA, EstadoAsignacion.AUDITADA].includes(plan.asignacion?.estado)) {
            throw new BadRequestException('El cuadre de este periodo ya se cerró; no se pueden registrar más compras');
        }
        if (dto.fechaCompra > new Date().toISOString().slice(0, 10)) {
            throw new BadRequestException('La fecha de compra no puede ser futura');
        }
        if (dto.proveedorId) {
            const proveedor = await this.provRepo.findOne({ where: { id: dto.proveedorId }, relations: { escuela: true } });
            if (!proveedor || proveedor.escuela?.id !== plan.escuela.id) {
                throw new BadRequestException('El proveedor no es de esta escuela');
            }
        }
        const ids = dto.items.map(i => i.alimentoId);
        if (new Set(ids).size !== ids.length) {
            throw new BadRequestException('Un alimento aparece dos veces; únelo en un solo renglón');
        }
        const existentes = await this.alimentoRepo.count({ where: ids.map(id => ({ id })) });
        if (existentes !== new Set(ids).size) throw new BadRequestException('Hay alimentos que no están en el catálogo');

        // El total se calcula aquí, con lo que dicen los renglones.
        const total = redondear2(dto.items.reduce((s, i) => s + redondear2(i.cantidadComprada * i.precioUnitarioQ), 0));
        if (!(total > 0)) throw new BadRequestException('La compra no tiene montos');
        const comprometido = await this.comprometido(plan.asignacion.id);
        const monto = Number(plan.asignacion.montoTotalQ);
        if (comprometido + total > monto + 0.005) {
            throw new BadRequestException(
                `Con esta compra se gastarían Q${(comprometido + total).toFixed(2)} y el monto asignado es Q${monto.toFixed(2)}`);
        }

        const compra = this.compraRepo.create({
            plan: { id: plan.id } as any,
            proveedor: dto.proveedorId ? { id: dto.proveedorId } as any : null,
            usuario: { id: usuario.sub } as any,
            fechaCompra: dto.fechaCompra,
            totalGastadoQ: total,
            numeroFactura: dto.numeroFactura?.trim() || undefined,
            autorizacionFel: dto.autorizacionFel?.trim() || null,
            observaciones: dto.observaciones?.trim() || undefined,
            items: dto.items.map(i => ({
                alimento: { id: i.alimentoId } as any,
                cantidadComprada: i.cantidadComprada,
                unidad: i.unidad.trim(),
                precioUnitarioQ: i.precioUnitarioQ,
            }) as ItemCompra),
        });
        const guardada = await this.compraRepo.save(compra);
        return this.vista(await this.compraConAcceso(guardada.id, usuario));
    }

    // Suma de las compras de la asignación que no fueron rechazadas.
    private async comprometido(asignacionId: string): Promise<number> {
        const fila = await this.compraRepo.createQueryBuilder('c')
            .innerJoin('c.plan', 'p')
            .select('COALESCE(SUM(c.total_gastado_q), 0)', 'total')
            .where('p.asignacion_id = :asignacionId', { asignacionId })
            .andWhere('c.estado <> :rechazada', { rechazada: EstadoCompra.RECHAZADA })
            .getRawOne<{ total: string }>();
        return Number(fila?.total ?? 0);
    }

    async cargarFactura(id: string, file: Express.Multer.File, usuario: UsuarioToken) {
        if (!file?.buffer?.length) throw new BadRequestException('Debes adjuntar una factura PDF o imagen');
        const tipo = tipoArchivoFactura(file.buffer);
        if (!tipo) throw new BadRequestException('La factura debe ser PDF, JPEG, PNG o WebP');
        const compra = await this.compraConAcceso(id, usuario);
        if (compra.estado !== EstadoCompra.REGISTRADA) {
            throw new BadRequestException('Solo se pueden adjuntar facturas a compras pendientes de revisión');
        }
        await this.compraRepo.update(id, {
            facturaContenido: file.buffer,
            facturaNombreOriginal: file.originalname.slice(0, 255),
            facturaMimeType: tipo,
            facturaTamanoBytes: file.size,
            imagenFactura: null as any,
        });
        return { compraId: id, nombre: file.originalname };
    }

    async getFactura(id: string, usuario: UsuarioToken) {
        await this.compraConAcceso(id, usuario);
        const compra = await this.compraRepo.createQueryBuilder('c')
            .select(['c.id', 'c.facturaNombreOriginal', 'c.facturaMimeType'])
            .addSelect('c.facturaContenido')
            .where('c.id = :id', { id })
            .getOne();
        if (!compra?.facturaContenido?.length) {
            throw new NotFoundException('La compra no tiene factura guardada; vuelve a adjuntarla');
        }
        return compra;
    }

    // La OPF anota cómo llegó el producto. No cambia el estado de la compra.
    async registrarRecepcion(id: string, dto: RecepcionCompraDto, usuario: UsuarioToken) {
        const compra = await this.compraConAcceso(id, usuario);
        if (compra.estado !== EstadoCompra.REGISTRADA) {
            throw new BadRequestException('La compra ya fue revisada');
        }
        const observaciones = dto.observaciones?.trim() || null;
        if (!dto.conforme && !observaciones) {
            throw new BadRequestException('Escribe qué llegó mal o qué faltó');
        }
        await this.compraRepo.update(id, {
            recibidoEn: new Date(),
            recibidoPor: { id: usuario.sub } as any,
            recepcionConforme: dto.conforme,
            recepcionObservaciones: observaciones,
        });
        return this.vista(await this.compraConAcceso(id, usuario));
    }

    async getConciliacion(id: string, usuario: UsuarioToken) {
        const compra = await this.compraConAcceso(id, usuario);

        // Un alimento puede venir en varias compras del plan (los perecederos, cada semana): se suman.
        const planned = new Map<string, { nombre: string; cantidad: number; subtotal: number | null }>();
        for (const item of compra.plan?.items ?? []) {
            const cantidad = Number(item.cantidadAComprar);
            const subtotal = item.precioUnitarioQ == null ? null : Math.round(cantidad * Number(item.precioUnitarioQ) * 100) / 100;
            const previo = planned.get(item.alimento.id);
            planned.set(item.alimento.id, previo
                ? { nombre: previo.nombre, cantidad: previo.cantidad + cantidad, subtotal: previo.subtotal == null || subtotal == null ? null : previo.subtotal + subtotal }
                : { nombre: item.alimento.nombre, cantidad, subtotal });
        }
        const actual = new Map<string, ItemCompra>();
        for (const item of compra.items ?? []) actual.set(item.alimento.id, item);

        const alimentoIds = new Set([...planned.keys(), ...actual.keys()]);
        const partidas = [...alimentoIds].map(alimentoId => {
            const planItem = planned.get(alimentoId);
            const actualItem = actual.get(alimentoId);
            const cantidadPlaneada = Math.round((planItem?.cantidad ?? 0) * 1000) / 1000;
            const cantidadComprada = Number(actualItem?.cantidadComprada ?? 0);
            const subtotalPlaneado = planItem?.subtotal == null ? null : Math.round(planItem.subtotal * 100) / 100;
            const subtotalReal = actualItem
                ? Math.round(cantidadComprada * Number(actualItem.precioUnitarioQ) * 100) / 100
                : 0;
            return {
                alimentoId,
                alimento: actualItem?.alimento?.nombre ?? planItem?.nombre ?? 'Alimento',
                cantidadPlaneada,
                cantidadComprada,
                diferenciaCantidad: Math.round((cantidadComprada - cantidadPlaneada) * 1000) / 1000,
                subtotalPlaneado,
                subtotalReal,
                diferenciaCosto: subtotalPlaneado == null ? null : Math.round((subtotalReal - subtotalPlaneado) * 100) / 100,
                estado: !planItem ? 'no_planificado' : !actualItem ? 'no_comprado' : cantidadComprada === cantidadPlaneada ? 'coincide' : 'diferencia',
            };
        });
        const tieneDiferencias = partidas.some(partida => partida.estado !== 'coincide');
        const comprasTotal = Math.round(partidas.reduce((total, partida) => total + partida.subtotalReal, 0) * 100) / 100;

        return {
            ok: true,
            mensaje: 'Conciliación calculada; requiere revisión humana y no constituye aprobación automática',
            data: {
                compraId: compra.id,
                estadoCompra: compra.estado,
                facturaAdjunta: Boolean(compra.facturaTamanoBytes),
                totalDeclarado: Number(compra.totalGastadoQ),
                totalCalculadoPartidas: comprasTotal,
                diferenciaTotalDeclarado: Math.round((Number(compra.totalGastadoQ) - comprasTotal) * 100) / 100,
                montoPresupuestado: Number(compra.plan?.costoEstimadoQ ?? 0),
                diferenciaVsPresupuesto: Math.round((Number(compra.totalGastadoQ) - Number(compra.plan?.costoEstimadoQ ?? 0)) * 100) / 100,
                tieneDiferencias,
                partidas,
            },
        };
    }

    // Verificar cierra la compra y sube el inventario. Nadie verifica su propia compra.
    async verificarCompra(id: string, usuario: UsuarioToken) {
        const compra = await this.compraConAcceso(id, usuario);
        if (compra.estado !== EstadoCompra.REGISTRADA) throw new BadRequestException('La compra ya fue revisada');
        if (compra.usuario?.id === usuario.sub) {
            throw new ForbiddenException('Otra persona debe verificar la compra que tú registraste');
        }
        const faltan: string[] = [];
        if (!compra.facturaTamanoBytes) faltan.push('el archivo de la factura');
        if (!compra.numeroFactura?.trim()) faltan.push('el número de factura');
        if (!compra.proveedor) faltan.push('el proveedor');
        else if (!compra.proveedor.nit) faltan.push('el NIT del proveedor');
        if (!compra.recibidoEn) faltan.push('la recepción');
        else if (!compra.recepcionConforme) faltan.push('una recepción conforme');
        if (faltan.length) throw new BadRequestException(`Para verificar falta ${faltan.join(', ')}`);

        const totalPartidas = redondear2((compra.items ?? []).reduce(
            (total, item) => total + redondear2(Number(item.cantidadComprada) * Number(item.precioUnitarioQ)), 0));
        if (Math.abs(totalPartidas - Number(compra.totalGastadoQ)) > 0.01) {
            throw new BadRequestException('El total de las partidas no coincide con el total declarado; revisa la conciliación');
        }

        const escuelaId = compra.plan.escuela.id;
        const sinInventario: string[] = [];
        await this.dataSource.transaction(async manager => {
            const cambio = await manager.update(CompraRealizada, { id, estado: EstadoCompra.REGISTRADA }, {
                estado: EstadoCompra.VERIFICADA,
                revisadoPor: { id: usuario.sub } as any,
                revisadoEn: new Date(),
            });
            if (!cambio.affected) throw new BadRequestException('La compra ya fue revisada');
            for (const item of compra.items ?? []) {
                const cantidad = cantidadEnInventario(Number(item.cantidadComprada), item.unidad, item.alimento.unidadInventario);
                if (cantidad == null) {
                    sinInventario.push(`${item.alimento.nombre} (${item.unidad} → ${item.alimento.unidadInventario})`);
                    continue;
                }
                let inv = await manager.findOne(Inventario, { where: { escuela: { id: escuelaId }, alimento: { id: item.alimento.id } } });
                inv ??= await manager.save(manager.create(Inventario, {
                    escuela: { id: escuelaId } as any, alimento: { id: item.alimento.id } as any, existenciaActual: 0, stockMinimo: 0,
                }));
                // El trigger de la base suma la existencia.
                await manager.save(manager.create(MovimientoInventario, {
                    inventario: { id: inv.id } as any,
                    usuario: { id: usuario.sub } as any,
                    tipo: TipoMovimiento.INGRESO,
                    cantidad,
                    motivo: `Compra ${compra.numeroFactura}`.slice(0, 200),
                }));
            }
        });
        await this.avisos?.avisar(compra.usuario?.id, {
            clave: `verificada:${compra.id}`,
            tipo: 'compra_verificada',
            escuelaId,
            titulo: `Compra verificada en ${compra.plan.escuela.nombre}`,
            mensaje: `La compra del ${fechaLarga(compra.fechaCompra)} por ${quetzales(Number(compra.totalGastadoQ))} quedó verificada y sumada al inventario.`,
            enlace: '/compras/realizadas',
        });
        return {
            ok: true,
            mensaje: sinInventario.length
                ? `Compra verificada. Suma a mano al inventario: ${sinInventario.join(', ')}`
                : 'Compra verificada y sumada al inventario',
            data: { sinInventario },
        };
    }

    async rechazarCompra(id: string, dto: RechazarCompraDto, usuario: UsuarioToken) {
        const compra = await this.compraConAcceso(id, usuario);
        if (compra.estado !== EstadoCompra.REGISTRADA) throw new BadRequestException('La compra ya fue revisada');
        if (compra.usuario?.id === usuario.sub) {
            throw new ForbiddenException('Otra persona debe rechazar la compra que tú registraste');
        }
        await this.compraRepo.update(id, {
            estado: EstadoCompra.RECHAZADA,
            revisadoPor: { id: usuario.sub } as any,
            revisadoEn: new Date(),
            motivoRechazo: dto.motivo.trim(),
        });
        await this.avisos?.avisar(compra.usuario?.id, {
            clave: `rechazada:${compra.id}`,
            tipo: 'compra_rechazada',
            escuelaId: compra.plan.escuela.id,
            titulo: `Compra rechazada en ${compra.plan.escuela.nombre}`,
            mensaje: `La compra del ${fechaLarga(compra.fechaCompra)} por ${quetzales(Number(compra.totalGastadoQ))} fue rechazada. Motivo: ${dto.motivo.trim()}`,
            enlace: '/compras/realizadas',
        });
        return { ok: true, mensaje: 'Compra rechazada' };
    }

    // ── Resumen presupuestario ────────────────────────────────
    async getResumenPresupuestario(escuelaId: string, usuario: UsuarioToken) {
        const asig = await this.getAsignacionActiva(escuelaId, usuario);
        if (!asig) return { ok: false, mensaje: 'No hay asignación activa', data: null };
        const filas = await this.compraRepo.createQueryBuilder('c')
            .innerJoin('c.plan', 'p')
            .select('c.estado', 'estado').addSelect('COALESCE(SUM(c.total_gastado_q), 0)', 'total')
            .where('p.asignacion_id = :id', { id: asig.id })
            .groupBy('c.estado')
            .getRawMany<{ estado: string; total: string }>();
        const suma = (estado: string) => Number(filas.find(f => f.estado === estado)?.total ?? 0);
        const asignado = Number(asig.montoTotalQ);
        const gastado = suma(EstadoCompra.VERIFICADA);
        const pendiente = suma(EstadoCompra.REGISTRADA);
        return {
            ok: true,
            data: {
                asignado,
                gastado: redondear2(gastado),
                pendiente: redondear2(pendiente),
                saldo: redondear2(asignado - gastado - pendiente),
                porcentaje_ejecutado: asignado ? Math.round((gastado / asignado) * 1000) / 10 : 0,
                periodo_inicio: asig.periodoInicio,
                periodo_fin: asig.periodoFin,
            },
        };
    }
}
