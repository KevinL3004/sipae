// Reglas de los recordatorios. Funciones puras: reciben los datos y la fecha de hoy y
// devuelven qué avisos tocan. El servicio decide a quién le llega cada uno.

export type TipoAviso =
  | 'compra_proxima'
  | 'recepcion_pendiente'
  | 'verificacion_pendiente'
  | 'plan_sin_confirmar'
  | 'cierre_periodo'
  | 'compra_rechazada'
  | 'compra_verificada'
  | 'cuadre_enviado'
  | 'cuadre_aprobado'
  | 'cuadre_observado';

// Los recordatorios se recalculan cada vez; si la condición ya no se cumple, el aviso se cierra solo.
export const TIPOS_RECORDATORIO: readonly TipoAviso[] = [
  'compra_proxima', 'recepcion_pendiente', 'verificacion_pendiente', 'plan_sin_confirmar', 'cierre_periodo',
];

// opf: quienes compran y reciben en la escuela (director, docente encargado, secretaria).
// revisores: director de la escuela y técnico, que verifican compras.
export type Destino = 'opf' | 'revisores';

export interface Aviso {
  clave: string;
  tipo: TipoAviso;
  escuelaId: string;
  destino: Destino;
  titulo: string;
  mensaje: string;
  enlace: string;
  // A esta persona no le llega (quien registró una compra no la puede verificar).
  excluirUsuarioId?: string | null;
}

export interface PlanParaAvisos {
  id: string;
  escuelaId: string;
  escuela: string;
  compras: { fecha: string | null; alimento: string }[];
}

export interface CompraParaAvisos {
  id: string;
  escuelaId: string;
  escuela: string;
  fecha: string;
  totalQ: number;
  recibida: boolean;
  facturaAdjunta: boolean;
  registradoPorId: string | null;
}

export interface AsignacionParaAvisos {
  id: string;
  escuelaId: string;
  escuela: string;
  inicio: string;
  fin: string;
  planConfirmado: boolean;
}

export interface DatosAvisos {
  hoy: string;
  planes: PlanParaAvisos[];          // solo planes confirmados
  compras: CompraParaAvisos[];       // solo compras registradas (sin revisar)
  asignaciones: AsignacionParaAvisos[]; // solo asignaciones abiertas
}

// Días antes que se avisa.
export const DIAS_AVISO_COMPRA = 2;
export const DIAS_AVISO_PLAN = 7;
export const DIAS_AVISO_CIERRE = 5;

// Fecha de hoy en Guatemala (AAAA-MM-DD), sin importar la zona del servidor.
export function hoyGuatemala(ahora = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Guatemala', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(ahora);
}

export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
  'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// "hoy", "mañana" o "el 14 de diciembre".
export function cuando(fecha: string, hoy: string): string {
  if (fecha === hoy) return 'hoy';
  if (fecha === sumarDias(hoy, 1)) return 'mañana';
  const [, m, d] = fecha.split('-').map(Number);
  return `el ${d} de ${MESES[m - 1]}`;
}

export function fechaLarga(fecha: string): string {
  const [, m, d] = fecha.split('-').map(Number);
  return `${d} de ${MESES[m - 1]}`;
}

export function quetzales(monto: number): string {
  return `Q${monto.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function listaCorta(nombres: string[]): string {
  const unicos = [...new Set(nombres)];
  if (unicos.length <= 3) return unicos.join(', ');
  return `${unicos.slice(0, 3).join(', ')} y ${unicos.length - 3} más`;
}

export function armarRecordatorios(datos: DatosAvisos): Aviso[] {
  const { hoy } = datos;
  const limiteCompra = sumarDias(hoy, DIAS_AVISO_COMPRA);
  const avisos: Aviso[] = [];

  for (const plan of datos.planes) {
    const porFecha = new Map<string, string[]>();
    for (const c of plan.compras) {
      if (!c.fecha || c.fecha < hoy || c.fecha > limiteCompra) continue;
      porFecha.set(c.fecha, [...(porFecha.get(c.fecha) ?? []), c.alimento]);
    }
    for (const [fecha, alimentos] of [...porFecha].sort(([a], [b]) => a.localeCompare(b))) {
      avisos.push({
        clave: `compra:${plan.id}:${fecha}`,
        tipo: 'compra_proxima',
        escuelaId: plan.escuelaId,
        destino: 'opf',
        titulo: `Compra para ${cuando(fecha, hoy)} en ${plan.escuela}`,
        mensaje: `Según el plan, ${cuando(fecha, hoy)} toca comprar: ${listaCorta(alimentos)}.`,
        enlace: '/compras',
      });
    }
  }

  for (const compra of datos.compras) {
    if (!compra.recibida) {
      avisos.push({
        clave: `recepcion:${compra.id}`,
        tipo: 'recepcion_pendiente',
        escuelaId: compra.escuelaId,
        destino: 'opf',
        titulo: `Falta la recepción de una compra en ${compra.escuela}`,
        mensaje: `La compra del ${fechaLarga(compra.fecha)} por ${quetzales(compra.totalQ)} no tiene registrado si llegó bien.`,
        enlace: '/compras/realizadas',
      });
    } else if (compra.facturaAdjunta) {
      avisos.push({
        clave: `verificar:${compra.id}`,
        tipo: 'verificacion_pendiente',
        escuelaId: compra.escuelaId,
        destino: 'revisores',
        titulo: `Compra lista para verificar en ${compra.escuela}`,
        mensaje: `La compra del ${fechaLarga(compra.fecha)} por ${quetzales(compra.totalQ)} ya tiene factura y recepción.`,
        enlace: '/compras/realizadas',
        excluirUsuarioId: compra.registradoPorId,
      });
    }
  }

  const limitePlan = sumarDias(hoy, DIAS_AVISO_PLAN);
  const limiteCierre = sumarDias(hoy, DIAS_AVISO_CIERRE);
  for (const a of datos.asignaciones) {
    if (a.fin < hoy) continue;
    if (!a.planConfirmado && a.inicio <= limitePlan) {
      avisos.push({
        clave: `plan:${a.id}`,
        tipo: 'plan_sin_confirmar',
        escuelaId: a.escuelaId,
        destino: 'opf',
        titulo: `Falta confirmar el plan de ${a.escuela}`,
        mensaje: a.inicio <= hoy
          ? `El periodo empezó el ${fechaLarga(a.inicio)} y el plan de compras aún no está confirmado.`
          : `El periodo empieza ${cuando(a.inicio, hoy)} y el plan de compras aún no está confirmado.`,
        enlace: '/compras',
      });
    }
    if (a.fin <= limiteCierre) {
      avisos.push({
        clave: `cierre:${a.id}`,
        tipo: 'cierre_periodo',
        escuelaId: a.escuelaId,
        destino: 'opf',
        titulo: `El periodo de ${a.escuela} termina ${cuando(a.fin, hoy)}`,
        mensaje: 'Revisen que todas las compras tengan factura y recepción antes del cierre.',
        enlace: '/compras/realizadas',
      });
    }
  }

  return avisos;
}
