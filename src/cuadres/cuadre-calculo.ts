// Cálculo del cuadre del periodo. Sin IA y sin base de datos: recibe los datos y devuelve el informe.

/** 2026-12-16 → 16/12/2026 */
export function fechaDmy(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split('-');
  return d && m && a ? `${d}/${m}/${a}` : iso;
}

export type EstadoCompraCuadre = 'registrada' | 'verificada' | 'rechazada';

export interface CompraCuadre {
  id: string;
  fecha: string;
  estado: EstadoCompraCuadre;
  totalQ: number;
  numeroFactura: string | null;
  autorizacionFel: string | null;
  facturaAdjunta: boolean;
  recibida: boolean;
  proveedor: { id: string; nombre: string; nit: string | null; acreditadoMaga: boolean } | null;
  items: { alimentoId: string; alimento: string; cantidad: number; unidad: string; subtotalQ: number }[];
}

export interface ItemPlanCuadre {
  alimentoId: string;
  alimento: string;
  cantidad: number;
  unidad: string;
  subtotalQ: number | null;
}

export interface InventarioCuadre {
  alimento: string;
  existencia: number;
  unidad: string;
}

export interface DatosCuadre {
  escuela: { nombre: string; codigoMineduc: string; municipio: string; departamento: string; matriculaActual: number };
  asignacion: { montoTotalQ: number; periodoInicio: string; periodoFin: string; inscritos: number | null; diasEfectivos: number | null };
  compras: CompraCuadre[];
  plan: ItemPlanCuadre[];
  inventario: InventarioCuadre[];
  minimoAgriculturaFamiliar: number;
  hoy: string;
  generadoEn: string;
}

export type EstadoAlimento = 'completo' | 'faltante' | 'de_mas' | 'fuera_de_plan' | 'unidad_distinta';

export interface FilaAlimento {
  alimento: string;
  unidad: string;
  planificado: number;
  comprado: number;
  diferencia: number;
  planificadoQ: number;
  gastadoQ: number;
  estado: EstadoAlimento;
}

export interface FilaFactura {
  fecha: string;
  proveedor: string;
  nit: string | null;
  acreditadoMaga: boolean;
  numero: string | null;
  autorizacionFel: string | null;
  totalQ: number;
  archivo: boolean;
  recibida: boolean;
}

export interface FilaProveedor {
  proveedor: string;
  nit: string | null;
  acreditadoMaga: boolean;
  compras: number;
  totalQ: number;
}

export interface ResultadoCuadre {
  version: 1;
  generadoEn: string;
  escuela: DatosCuadre['escuela'];
  periodo: { inicio: string; fin: string; diasEfectivos: number | null };
  estudiantes: number;
  totales: {
    asignadoQ: number;
    planificadoQ: number;
    gastadoQ: number;
    porVerificarQ: number;
    rechazadoQ: number;
    saldoQ: number;
    ejecucionPct: number;
  };
  conteo: { verificadas: number; porVerificar: number; rechazadas: number; sinNumeroFactura: number; sinArchivoFactura: number };
  facturas: FilaFactura[];
  proveedores: FilaProveedor[];
  alimentos: FilaAlimento[];
  inventario: InventarioCuadre[];
  agriculturaFamiliar: { porcentaje: number; minimo: number; cumple: boolean; familiarQ: number; totalQ: number };
  alertas: string[];
  // Lo que impide que el director cierre el cuadre.
  bloqueos: string[];
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const r3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const dinero = (n: number) => `Q${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const llaveUnidad = (u: string) => u.trim().toLowerCase();

export function calcularCuadre(datos: DatosCuadre): ResultadoCuadre {
  const verificadas = datos.compras.filter(c => c.estado === 'verificada');
  const porVerificar = datos.compras.filter(c => c.estado === 'registrada');
  const rechazadas = datos.compras.filter(c => c.estado === 'rechazada');
  const suma = (lista: CompraCuadre[]) => r2(lista.reduce((s, c) => s + Number(c.totalQ), 0));

  const asignadoQ = r2(Number(datos.asignacion.montoTotalQ));
  const gastadoQ = suma(verificadas);
  const porVerificarQ = suma(porVerificar);
  const planificadoQ = r2(datos.plan.reduce((s, i) => s + (i.subtotalQ ?? 0), 0));

  const facturas: FilaFactura[] = [...verificadas]
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
    .map(c => ({
      fecha: c.fecha,
      proveedor: c.proveedor?.nombre ?? 'Sin proveedor',
      nit: c.proveedor?.nit || null,
      acreditadoMaga: Boolean(c.proveedor?.acreditadoMaga),
      numero: c.numeroFactura?.trim() || null,
      autorizacionFel: c.autorizacionFel?.trim() || null,
      totalQ: r2(Number(c.totalQ)),
      archivo: c.facturaAdjunta,
      recibida: c.recibida,
    }));

  const porProveedor = new Map<string, FilaProveedor>();
  for (const c of verificadas) {
    const llave = c.proveedor?.id ?? '';
    const fila = porProveedor.get(llave) ?? {
      proveedor: c.proveedor?.nombre ?? 'Sin proveedor',
      nit: c.proveedor?.nit || null,
      acreditadoMaga: Boolean(c.proveedor?.acreditadoMaga),
      compras: 0,
      totalQ: 0,
    };
    fila.compras++;
    fila.totalQ = r2(fila.totalQ + Number(c.totalQ));
    porProveedor.set(llave, fila);
  }
  const proveedores = [...porProveedor.values()].sort((a, b) => b.totalQ - a.totalQ);

  const alimentos = compararAlimentos(datos.plan, verificadas);

  // Ley art. 15 y Reglamento art. 20-21: cuenta lo comprado a agricultores familiares acreditados por MAGA.
  const familiarQ = suma(verificadas.filter(c => c.proveedor?.acreditadoMaga));
  const porcentajeAF = gastadoQ > 0 ? Math.round((familiarQ / gastadoQ) * 1000) / 10 : 0;
  const agriculturaFamiliar = {
    porcentaje: porcentajeAF,
    minimo: datos.minimoAgriculturaFamiliar,
    cumple: gastadoQ > 0 && porcentajeAF >= datos.minimoAgriculturaFamiliar,
    familiarQ,
    totalQ: gastadoQ,
  };

  const sinNumeroFactura = facturas.filter(f => !f.numero).length;
  const sinArchivoFactura = facturas.filter(f => !f.archivo).length;

  const bloqueos: string[] = [];
  if (porVerificar.length) {
    bloqueos.push(`${plural(porVerificar.length, 'compra está', 'compras están')} por verificar (${dinero(porVerificarQ)}). Verifíquenlas o recházenlas antes de cerrar.`);
  }

  const alertas: string[] = [];
  if (datos.hoy < datos.asignacion.periodoFin) {
    alertas.push(`El periodo termina el ${fechaDmy(datos.asignacion.periodoFin)}; después de cerrar ya no se pueden registrar compras.`);
  }
  if (!verificadas.length) alertas.push('No hay compras verificadas en este periodo.');
  if (sinNumeroFactura) alertas.push(`${plural(sinNumeroFactura, 'compra verificada no tiene', 'compras verificadas no tienen')} número de factura.`);
  if (sinArchivoFactura) alertas.push(`${plural(sinArchivoFactura, 'compra verificada no tiene', 'compras verificadas no tienen')} el archivo de la factura.`);
  if (gastadoQ > 0 && !agriculturaFamiliar.cumple) {
    alertas.push(`Agricultura familiar en ${porcentajeAF} %; el mínimo es ${datos.minimoAgriculturaFamiliar} %.`);
  }
  const faltantes = alimentos.filter(a => a.estado === 'faltante').length;
  if (faltantes) alertas.push(`${plural(faltantes, 'alimento se compró', 'alimentos se compraron')} en menor cantidad que lo planificado.`);
  if (alimentos.some(a => a.estado === 'unidad_distinta')) {
    alertas.push('Hay alimentos que se compraron en otra unidad que la del plan; revisen esas filas a mano.');
  }

  return {
    version: 1,
    generadoEn: datos.generadoEn,
    escuela: datos.escuela,
    periodo: { inicio: datos.asignacion.periodoInicio, fin: datos.asignacion.periodoFin, diasEfectivos: datos.asignacion.diasEfectivos },
    estudiantes: datos.asignacion.inscritos ?? datos.escuela.matriculaActual,
    totales: {
      asignadoQ,
      planificadoQ,
      gastadoQ,
      porVerificarQ,
      rechazadoQ: suma(rechazadas),
      saldoQ: r2(asignadoQ - gastadoQ),
      ejecucionPct: asignadoQ > 0 ? Math.round((gastadoQ / asignadoQ) * 1000) / 10 : 0,
    },
    conteo: {
      verificadas: verificadas.length,
      porVerificar: porVerificar.length,
      rechazadas: rechazadas.length,
      sinNumeroFactura,
      sinArchivoFactura,
    },
    facturas,
    proveedores,
    alimentos,
    inventario: datos.inventario
      .filter(i => Number(i.existencia) > 0)
      .map(i => ({ alimento: i.alimento, existencia: r3(Number(i.existencia)), unidad: i.unidad }))
      .sort((a, b) => a.alimento.localeCompare(b.alimento, 'es')),
    agriculturaFamiliar,
    alertas,
    bloqueos,
  };
}

// Planificado contra comprado (solo compras verificadas), por alimento y unidad.
export function compararAlimentos(plan: ItemPlanCuadre[], verificadas: CompraCuadre[]): FilaAlimento[] {
  const filas = new Map<string, FilaAlimento & { alimentoId: string }>();
  const fila = (alimentoId: string, alimento: string, unidad: string) => {
    const llave = `${alimentoId}|${llaveUnidad(unidad)}`;
    let f = filas.get(llave);
    if (!f) {
      f = { alimentoId, alimento, unidad: unidad.trim(), planificado: 0, comprado: 0, diferencia: 0, planificadoQ: 0, gastadoQ: 0, estado: 'completo' };
      filas.set(llave, f);
    }
    return f;
  };
  for (const i of plan) {
    const f = fila(i.alimentoId, i.alimento, i.unidad);
    f.planificado += Number(i.cantidad);
    f.planificadoQ += i.subtotalQ ?? 0;
  }
  for (const c of verificadas) {
    for (const i of c.items) {
      const f = fila(i.alimentoId, i.alimento, i.unidad);
      f.comprado += Number(i.cantidad);
      f.gastadoQ += Number(i.subtotalQ);
    }
  }

  const unidadesPorAlimento = new Map<string, number>();
  for (const f of filas.values()) unidadesPorAlimento.set(f.alimentoId, (unidadesPorAlimento.get(f.alimentoId) ?? 0) + 1);

  return [...filas.values()]
    .map(({ alimentoId, ...f }) => {
      const planificado = r3(f.planificado);
      const comprado = r3(f.comprado);
      const diferencia = r3(comprado - planificado);
      let estado: EstadoAlimento;
      if ((unidadesPorAlimento.get(alimentoId) ?? 0) > 1) estado = 'unidad_distinta';
      else if (planificado === 0) estado = 'fuera_de_plan';
      else if (Math.abs(diferencia) < 0.001) estado = 'completo';
      else estado = diferencia < 0 ? 'faltante' : 'de_mas';
      return { ...f, planificado, comprado, diferencia, planificadoQ: r2(f.planificadoQ), gastadoQ: r2(f.gastadoQ), estado };
    })
    .sort((a, b) => a.alimento.localeCompare(b.alimento, 'es') || a.unidad.localeCompare(b.unidad));
}

export const ETIQUETA_ESTADO_ALIMENTO: Record<EstadoAlimento, string> = {
  completo: 'Completo',
  faltante: 'Faltó comprar',
  de_mas: 'Se compró de más',
  fuera_de_plan: 'Fuera del plan',
  unidad_distinta: 'Otra unidad',
};
