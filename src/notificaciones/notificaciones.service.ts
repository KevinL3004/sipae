import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, LessThan, MoreThanOrEqual, Not, Repository } from 'typeorm';
import { Notificacion } from './notificacion.entity.js';
import {
  armarRecordatorios, hoyGuatemala, TIPOS_RECORDATORIO,
  type Aviso, type DatosAvisos,
} from './avisos.js';
import { Usuario, RolUsuario } from '../users/usuario.entity.js';
import { UsuarioEscuela } from '../escuelas/usuario-escuela.entity.js';
import { PlanCompra, EstadoPlan } from '../compras/plan-compra.entity.js';
import { CompraRealizada, EstadoCompra } from '../compras/compra-realizada.entity.js';
import { AsignacionPresupuesto, EstadoAsignacion } from '../compras/asignacion-presupuesto.entity.js';
import { CorreoService } from '../correo/correo.service.js';
import { origenesPermitidos } from '../config/env.js';
import type { UsuarioToken } from '../escuelas/acceso-escuela.js';

const ROLES_OPF: string[] = [RolUsuario.DIRECTOR, RolUsuario.DOCENTE, RolUsuario.SECRETARIA];
const RECALCULAR_CADA_MS = 60_000;
const MAX_LISTA = 50;
const DIA_MS = 24 * 60 * 60 * 1000;

interface Destinatario { usuarioId: string; aviso: Aviso }

@Injectable()
export class NotificacionesService {
  private readonly logger = new Logger(NotificacionesService.name);
  // Última vez que se recalcularon los recordatorios de cada persona, para no hacerlo en cada consulta.
  private readonly recalculado = new Map<string, number>();

  constructor(
    @InjectRepository(Notificacion) private readonly repo: Repository<Notificacion>,
    @InjectRepository(Usuario) private readonly usuarios: Repository<Usuario>,
    @InjectRepository(UsuarioEscuela) private readonly usuarioEscuela: Repository<UsuarioEscuela>,
    @InjectRepository(PlanCompra) private readonly planes: Repository<PlanCompra>,
    @InjectRepository(CompraRealizada) private readonly compras: Repository<CompraRealizada>,
    @InjectRepository(AsignacionPresupuesto) private readonly asignaciones: Repository<AsignacionPresupuesto>,
    private readonly correo: CorreoService,
    private readonly config: ConfigService,
  ) {}

  // ── Para la persona que entra al sistema ─────────────────────────────────

  async listar(usuario: UsuarioToken) {
    await this.recalcularPara(usuario).catch((e: unknown) => {
      this.logger.error(`No se pudieron recalcular los avisos: ${String(e)}`);
    });
    const avisos = await this.repo.find({
      where: { usuarioId: usuario.sub, resueltaEn: IsNull() },
      order: { creadoEn: 'DESC' },
      take: MAX_LISTA,
    });
    const noLeidas = await this.repo.count({
      where: { usuarioId: usuario.sub, resueltaEn: IsNull(), leidaEn: IsNull() },
    });
    return {
      ok: true,
      mensaje: noLeidas ? `Tienes ${noLeidas} ${noLeidas === 1 ? 'aviso nuevo' : 'avisos nuevos'}` : 'Sin avisos nuevos',
      data: {
        noLeidas,
        avisos: avisos.map(a => ({
          id: a.id, tipo: a.tipo, titulo: a.titulo, mensaje: a.mensaje, enlace: a.enlace,
          leida: Boolean(a.leidaEn), creadoEn: a.creadoEn,
        })),
      },
    };
  }

  async marcarLeida(id: string, usuario: UsuarioToken) {
    const r = await this.repo.update({ id, usuarioId: usuario.sub, leidaEn: IsNull() }, { leidaEn: new Date() });
    if (!r.affected && !(await this.repo.exists({ where: { id, usuarioId: usuario.sub } }))) {
      throw new NotFoundException('Aviso no encontrado');
    }
    return { ok: true, mensaje: 'Aviso marcado como leído', data: null };
  }

  async marcarTodas(usuario: UsuarioToken) {
    await this.repo.update({ usuarioId: usuario.sub, leidaEn: IsNull() }, { leidaEn: new Date() });
    return { ok: true, mensaje: 'Todos los avisos quedaron leídos', data: null };
  }

  async preferencias(usuario: UsuarioToken) {
    const u = await this.usuarios.findOne({ where: { id: usuario.sub } });
    if (!u) throw new NotFoundException('Usuario no encontrado');
    return {
      ok: true, mensaje: 'Preferencias de avisos',
      data: { avisosCorreo: u.avisosCorreo, tieneCorreo: Boolean(u.correo) },
    };
  }

  async cambiarPreferencias(usuario: UsuarioToken, avisosCorreo: boolean) {
    await this.usuarios.update({ id: usuario.sub }, { avisosCorreo });
    return {
      ok: true,
      mensaje: avisosCorreo ? 'Vas a recibir los avisos por correo' : 'Ya no vas a recibir avisos por correo',
      data: { avisosCorreo },
    };
  }

  // ── Avisos de algo que acaba de pasar (los crea otro módulo) ─────────────

  async avisar(usuarioId: string | null | undefined, aviso: Omit<Aviso, 'destino' | 'excluirUsuarioId'>): Promise<void> {
    if (!usuarioId) return;
    try {
      await this.repo.createQueryBuilder().insert().into(Notificacion).values({
        usuarioId, escuelaId: aviso.escuelaId, tipo: aviso.tipo, clave: aviso.clave,
        titulo: aviso.titulo, mensaje: aviso.mensaje, enlace: aviso.enlace,
      }).orIgnore().execute();
    } catch (e: unknown) {
      // Un aviso que no se guarda no debe tumbar la acción que lo generó.
      this.logger.error(`No se pudo guardar el aviso ${aviso.tipo}: ${String(e)}`);
    }
  }

  // Aviso a la gente de una escuela: 'opf' (director, docente encargado, secretaria) o 'revisores' (director y técnico).
  async avisarEscuela(aviso: Omit<Aviso, 'excluirUsuarioId'>, excluirUsuarioId?: string): Promise<string[]> {
    const destinatarios = await this.resolverDestinatarios([{ ...aviso, excluirUsuarioId }], null);
    for (const d of destinatarios) await this.avisar(d.usuarioId, aviso);
    return destinatarios.map(d => d.usuarioId);
  }

  // ── Tarea diaria (la llama GitHub Actions) ───────────────────────────────

  async generarYEnviar(ahora = new Date()) {
    const hoy = hoyGuatemala(ahora);
    const avisos = armarRecordatorios(await this.recolectar(null, hoy));
    const destinatarios = await this.resolverDestinatarios(avisos, null);
    const cambios = await this.sincronizar(destinatarios, null);
    const correos = await this.enviarResumenes();
    const borrados = await this.limpiar(ahora);
    this.logger.log(`Avisos: ${cambios.nuevos} nuevos, ${cambios.resueltos} resueltos, ${correos} correos`);
    return {
      ok: true,
      mensaje: `Avisos al día: ${cambios.nuevos} nuevos, ${cambios.resueltos} resueltos y ${correos} correos enviados`,
      data: { ...cambios, correos, borrados },
    };
  }

  // ── Interno ──────────────────────────────────────────────────────────────

  private async recalcularPara(usuario: UsuarioToken): Promise<void> {
    const ahora = Date.now();
    if (ahora - (this.recalculado.get(usuario.sub) ?? 0) < RECALCULAR_CADA_MS) return;
    this.recalculado.set(usuario.sub, ahora);

    const esTecnico = usuario.rol === RolUsuario.TECNICO;
    let escuelaIds: string[] | null = null;
    if (!esTecnico) {
      const filas = await this.usuarioEscuela.find({
        where: { usuario: { id: usuario.sub }, activo: true },
      });
      escuelaIds = filas.map(f => f.escuela.id);
    }
    const avisos = escuelaIds?.length === 0 ? [] : armarRecordatorios(await this.recolectar(escuelaIds, hoyGuatemala()));
    const destinatarios = (await this.resolverDestinatarios(avisos, escuelaIds))
      .filter(d => d.usuarioId === usuario.sub);
    await this.sincronizar(destinatarios, usuario.sub);
  }

  async recolectar(escuelaIds: string[] | null, hoy: string): Promise<DatosAvisos> {
    const enEscuelas = escuelaIds ? { escuela: { id: In(escuelaIds) } } : {};

    const asignaciones = await this.asignaciones.find({
      where: {
        ...enEscuelas,
        estado: In([EstadoAsignacion.PENDIENTE, EstadoAsignacion.ACTIVA]),
        periodoFin: MoreThanOrEqual(hoy),
      },
    });
    const abiertas = asignaciones.map(a => a.id);

    const planes = abiertas.length
      ? await this.planes.find({
        where: { asignacion: { id: In(abiertas) }, estado: In([EstadoPlan.APROBADO, EstadoPlan.EJECUTADO]) },
      })
      : [];
    const confirmadas = new Set(planes.map(p => p.asignacion.id));

    const compras = await this.compras.find({
      where: { estado: EstadoCompra.REGISTRADA, ...(escuelaIds ? { plan: { escuela: { id: In(escuelaIds) } } } : {}) },
      relations: { usuario: true },
    });

    return {
      hoy,
      planes: planes
        .filter(p => p.estado === EstadoPlan.APROBADO)
        .map(p => ({
          id: p.id, escuelaId: p.escuela.id, escuela: p.escuela.nombre,
          compras: (p.items ?? []).map(i => ({ fecha: i.fechaCompraSugerida, alimento: i.alimento?.nombre ?? 'alimento' })),
        })),
      compras: compras.map(c => ({
        id: c.id, escuelaId: c.plan.escuela.id, escuela: c.plan.escuela.nombre,
        fecha: c.fechaCompra, totalQ: Number(c.totalGastadoQ),
        recibida: Boolean(c.recibidoEn), facturaAdjunta: Boolean(c.facturaTamanoBytes),
        registradoPorId: c.usuario?.id ?? null,
      })),
      asignaciones: asignaciones.map(a => ({
        id: a.id, escuelaId: a.escuela.id, escuela: a.escuela.nombre,
        inicio: a.periodoInicio, fin: a.periodoFin, planConfirmado: confirmadas.has(a.id),
      })),
    };
  }

  // A quién le llega cada aviso según su escuela y su rol.
  async resolverDestinatarios(avisos: Aviso[], escuelaIds: string[] | null): Promise<Destinatario[]> {
    if (!avisos.length) return [];
    const escuelas = [...new Set(avisos.map(a => a.escuelaId))]
      .filter(id => !escuelaIds || escuelaIds.includes(id));
    const filas = escuelas.length
      ? await this.usuarioEscuela.find({
        where: { escuela: { id: In(escuelas) }, activo: true, usuario: { activo: true } },
      })
      : [];
    const porEscuela = new Map<string, { id: string; rol: string }[]>();
    for (const f of filas) {
      const lista = porEscuela.get(f.escuela.id) ?? [];
      lista.push({ id: f.usuario.id, rol: f.usuario.rol });
      porEscuela.set(f.escuela.id, lista);
    }
    const tecnicos = avisos.some(a => a.destino === 'revisores')
      ? await this.usuarios.find({ where: { rol: RolUsuario.TECNICO, activo: true } })
      : [];

    const salida: Destinatario[] = [];
    for (const aviso of avisos) {
      const gente = porEscuela.get(aviso.escuelaId) ?? [];
      const ids = aviso.destino === 'opf'
        ? gente.filter(g => ROLES_OPF.includes(g.rol)).map(g => g.id)
        : [...gente.filter(g => g.rol === RolUsuario.DIRECTOR).map(g => g.id), ...tecnicos.map(t => t.id)];
      for (const usuarioId of new Set(ids)) {
        if (usuarioId !== aviso.excluirUsuarioId) salida.push({ usuarioId, aviso });
      }
    }
    return salida;
  }

  // Guarda los recordatorios nuevos, actualiza el texto de los que siguen y cierra los que ya no aplican.
  // Con usuarioId solo toca los de esa persona; sin él, los de todos.
  async sincronizar(destinatarios: Destinatario[], usuarioId: string | null) {
    const existentes = await this.repo.find({
      where: { tipo: In([...TIPOS_RECORDATORIO]), ...(usuarioId ? { usuarioId } : {}) },
    });
    const porLlave = new Map(existentes.map(n => [`${n.usuarioId}|${n.clave}`, n]));
    const vigentes = new Set<string>();
    const nuevos: Partial<Notificacion>[] = [];
    let reabiertos = 0;

    for (const { usuarioId: uid, aviso } of destinatarios) {
      const llave = `${uid}|${aviso.clave}`;
      if (vigentes.has(llave)) continue;
      vigentes.add(llave);
      const actual = porLlave.get(llave);
      if (!actual) {
        nuevos.push({
          usuarioId: uid, escuelaId: aviso.escuelaId, tipo: aviso.tipo, clave: aviso.clave,
          titulo: aviso.titulo, mensaje: aviso.mensaje, enlace: aviso.enlace,
        });
      } else if (actual.resueltaEn) {
        // Volvió a hacer falta: se muestra otra vez como nuevo.
        await this.repo.update(actual.id, {
          resueltaEn: null, leidaEn: null, correoEnviadoEn: null, titulo: aviso.titulo, mensaje: aviso.mensaje,
        });
        reabiertos++;
      } else if (actual.titulo !== aviso.titulo || actual.mensaje !== aviso.mensaje) {
        await this.repo.update(actual.id, { titulo: aviso.titulo, mensaje: aviso.mensaje });
      }
    }

    if (nuevos.length) {
      await this.repo.createQueryBuilder().insert().into(Notificacion).values(nuevos).orIgnore().execute();
    }

    const resolver = existentes
      .filter(n => !n.resueltaEn && !vigentes.has(`${n.usuarioId}|${n.clave}`))
      .map(n => n.id);
    if (resolver.length) await this.repo.update({ id: In(resolver) }, { resueltaEn: new Date() });

    return { nuevos: nuevos.length + reabiertos, resueltos: resolver.length };
  }

  // Un correo por persona con lo que tiene pendiente y no ha visto ni recibido por correo.
  private async enviarResumenes(): Promise<number> {
    if (!this.correo.habilitado) return 0;
    const pendientes = await this.repo.find({
      where: { resueltaEn: IsNull(), leidaEn: IsNull(), correoEnviadoEn: IsNull() },
      order: { creadoEn: 'ASC' },
    });
    if (!pendientes.length) return 0;

    const porUsuario = new Map<string, Notificacion[]>();
    for (const n of pendientes) porUsuario.set(n.usuarioId, [...(porUsuario.get(n.usuarioId) ?? []), n]);
    const personas = await this.usuarios.find({
      where: { id: In([...porUsuario.keys()]), activo: true, avisosCorreo: true, correo: Not(IsNull()) },
    });

    const frontend = origenesPermitidos(this.config.get('FRONTEND_URL'))[0];
    let enviados = 0;
    for (const persona of personas) {
      const lista = porUsuario.get(persona.id) ?? [];
      const ok = await this.correo.enviar({
        para: persona.correo!,
        asunto: resumenAsunto(lista.length),
        texto: resumenTexto(persona.nombreCompleto || persona.username, lista, frontend),
      });
      if (ok) {
        await this.repo.update({ id: In(lista.map(n => n.id)) }, { correoEnviadoEn: new Date() });
        enviados++;
      }
    }
    return enviados;
  }

  // Borra recordatorios cerrados hace más de 30 días y avisos leídos hace más de 60.
  private async limpiar(ahora: Date): Promise<number> {
    const a = await this.repo.delete({ resueltaEn: LessThan(new Date(ahora.getTime() - 30 * DIA_MS)) });
    const b = await this.repo.delete({
      tipo: Not(In([...TIPOS_RECORDATORIO])), leidaEn: LessThan(new Date(ahora.getTime() - 60 * DIA_MS)),
    });
    return (a.affected ?? 0) + (b.affected ?? 0);
  }
}

export function resumenAsunto(cantidad: number): string {
  return cantidad === 1 ? 'SIPAE: tienes 1 aviso pendiente' : `SIPAE: tienes ${cantidad} avisos pendientes`;
}

export function resumenTexto(nombre: string, avisos: Pick<Notificacion, 'titulo' | 'mensaje'>[], frontend?: string): string {
  const lineas = avisos.map(a => `- ${a.titulo}. ${a.mensaje}`);
  return [
    `Hola, ${nombre}:`,
    '',
    'Esto está pendiente en SIPAE:',
    '',
    ...lineas,
    '',
    frontend ? `Puedes verlo en ${frontend}/notificaciones` : 'Puedes verlo en SIPAE, en Avisos.',
    '',
    'Si no quieres recibir estos correos, apágalos en SIPAE, en Avisos.',
  ].join('\n');
}
