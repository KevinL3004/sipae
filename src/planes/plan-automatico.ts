// Plan automático de la OPF. Sin IA: fechas, multiplicaciones y reglas fijas.
// Cantidad = receta ÷ raciones de la receta × estudiantes, por cada día que toca ese menú,
// menos lo que ya hay en inventario. Los perecederos se compran por semana; el resto, en la primera compra.
import { normalizar } from '../planificacion/presupuesto.js';

export interface DiaPlan {
  fecha: string; // AAAA-MM-DD
  opcionCodigo: string;
}

export interface RenglonReceta {
  opcionCodigo: string;
  alimentoId: string | null;
  alimentoNombre: string;
  cantidad: number;
  unidad: string;
  porcionesReceta: number | null;
  origenCompra: string;
}

export interface AlimentoCatalogo {
  id: string;
  nombre: string;
  precioRefQ: number | null;
  unidadInventario: string;
  tipoCompra: string;
  origenCompra: string;
  diasVidaUtil: number | null;
}

export interface ItemCalculado {
  alimentoId: string;
  alimentoNombre: string;
  cantidad: number;
  unidad: string;
  fechaCompra: string;
  frecuencia: 'semanal' | 'unica';
  precioUnitarioQ: number | null;
  origenCompra: string;
  observacion: string | null;
}

export interface ProveedorParaSugerir {
  id: string;
  nombre: string;
  productosQueProvee: string | null;
  acreditadoMaga: boolean;
  municipio: string | null;
}

const fecha = (d: Date) => d.toISOString().slice(0, 10);
const aFecha = (texto: string) => new Date(`${texto}T00:00:00Z`);

// Días de lunes a viernes entre dos fechas, hasta completar los días efectivos del periodo.
export function diasHabiles(inicio: string, fin: string, maximo: number): string[] {
  const dias: string[] = [];
  const d = aFecha(inicio);
  const ultimo = aFecha(fin);
  while (d <= ultimo && dias.length < maximo) {
    const diaSemana = d.getUTCDay();
    if (diaSemana !== 0 && diaSemana !== 6) dias.push(fecha(d));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return dias;
}

// Lunes de la semana de una fecha; sirve de clave para agrupar por semana.
export function lunesDe(texto: string): string {
  const d = aFecha(texto);
  const diaSemana = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() - (diaSemana - 1));
  return fecha(d);
}

// M1, M2, … M10 en orden numérico, no alfabético.
export function ordenarOpciones(codigos: string[]): string[] {
  const numero = (c: string) => Number(c.replace(/\D/g, '')) || Number.MAX_SAFE_INTEGER;
  return [...new Set(codigos)].sort((a, b) => numero(a) - numero(b) || a.localeCompare(b));
}

// Rota los menús en orden sobre los días: día 1 → M1, día 2 → M2, … y vuelve a empezar.
export function rotarMenus(fechas: string[], opciones: string[]): DiaPlan[] {
  if (!opciones.length) return [];
  return fechas.map((f, i) => ({ fecha: f, opcionCodigo: opciones[i % opciones.length] }));
}

// Lleva una unidad de receta a la unidad en que se compra: onzas, gramos y kilos a libras.
// factor = cuántas unidades base hay en una unidad original.
export function unidadBase(unidad: string | null | undefined): { unidad: string; factor: number } | null {
  const u = normalizar(unidad).replace(/\.$/, '');
  if (!u || u === 'al gusto' || u === 'por definir') return null;
  if (['lb', 'lbs', 'libra', 'libras'].includes(u)) return { unidad: 'lb', factor: 1 };
  if (['oz', 'onza', 'onzas'].includes(u)) return { unidad: 'lb', factor: 1 / 16 };
  if (['g', 'gr', 'gramo', 'gramos'].includes(u)) return { unidad: 'lb', factor: 1 / 453.59237 };
  if (['kg', 'kilo', 'kilos', 'kilogramo', 'kilogramos'].includes(u)) return { unidad: 'lb', factor: 2.20462262 };
  if (['qq', 'quintal', 'quintales'].includes(u)) return { unidad: 'lb', factor: 100 };
  if (['arroba', 'arrobas'].includes(u)) return { unidad: 'lb', factor: 25 };
  if (['l', 'lt', 'litro', 'litros'].includes(u)) return { unidad: 'litro', factor: 1 };
  if (['ml', 'mililitro', 'mililitros'].includes(u)) return { unidad: 'litro', factor: 1 / 1000 };
  if (['u', 'und', 'unidad', 'unidades', 'unid'].includes(u)) return { unidad: 'unidad', factor: 1 };
  return { unidad: u.slice(0, 20), factor: 1 };
}

// Redondea hacia arriba para no comprar de menos: libras y litros a centésimas;
// lo que se cuenta (unidad, paquete, bolsa, lata…) a enteros.
export function redondearCompra(cantidad: number, unidad: string): number {
  if (unidad !== 'lb' && unidad !== 'litro') return Math.ceil(cantidad - 1e-9);
  return Math.ceil(cantidad * 100 - 1e-6) / 100;
}

function esPerecedero(a: AlimentoCatalogo): boolean | null {
  if (a.diasVidaUtil != null && a.diasVidaUtil <= 7) return true;
  if (a.tipoCompra === 'perecedero') return true;
  if (a.tipoCompra === 'no_perecedero') return false;
  return null;
}

export function calcularCompras(entrada: {
  dias: DiaPlan[];
  renglones: RenglonReceta[];
  estudiantes: number;
  alimentos: Map<string, AlimentoCatalogo>;
  inventario: Map<string, number>; // existencia en la unidad de inventario del alimento
}): { items: ItemCalculado[]; aCriterio: string[]; sinCatalogo: string[] } {
  const { dias, renglones, estudiantes, alimentos, inventario } = entrada;
  const porOpcion = new Map<string, RenglonReceta[]>();
  for (const r of renglones) porOpcion.set(r.opcionCodigo, [...(porOpcion.get(r.opcionCodigo) ?? []), r]);

  const aCriterio = new Set<string>();
  const sinCatalogo = new Set<string>();
  const grupos = new Map<string, ItemCalculado & { sinDefinir: boolean }>();
  const primerDia = dias[0]?.fecha;

  for (const dia of [...dias].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    for (const r of porOpcion.get(dia.opcionCodigo) ?? []) {
      const alimento = r.alimentoId ? alimentos.get(r.alimentoId) : undefined;
      if (!alimento) { sinCatalogo.add(r.alimentoNombre); continue; }
      const base = unidadBase(r.unidad);
      if (!base || !(r.cantidad > 0)) { aCriterio.add(alimento.nombre); continue; }
      const porRacion = r.porcionesReceta && r.porcionesReceta > 0 ? r.cantidad / r.porcionesReceta : r.cantidad;
      const necesidad = porRacion * base.factor * estudiantes;
      const perecedero = esPerecedero(alimento);
      const semanal = perecedero !== false;
      const clave = `${alimento.id}|${base.unidad}|${semanal ? lunesDe(dia.fecha) : 'inicio'}`;
      const existente = grupos.get(clave);
      if (existente) { existente.cantidad += necesidad; continue; }
      const origen = r.origenCompra && r.origenCompra !== 'por_definir' ? r.origenCompra : alimento.origenCompra;
      grupos.set(clave, {
        alimentoId: alimento.id,
        alimentoNombre: alimento.nombre,
        cantidad: necesidad,
        unidad: base.unidad,
        fechaCompra: semanal ? dia.fecha : primerDia,
        frecuencia: semanal ? 'semanal' : 'unica',
        precioUnitarioQ: precioEnUnidad(alimento, base.unidad),
        origenCompra: origen || 'por_definir',
        observacion: null,
        sinDefinir: perecedero === null,
      });
    }
  }

  const items = [...grupos.values()].sort((a, b) =>
    a.fechaCompra.localeCompare(b.fechaCompra) || a.alimentoNombre.localeCompare(b.alimentoNombre, 'es'));

  // Lo que ya hay en bodega se descuenta de las primeras compras.
  const restante = new Map(inventario);
  for (const item of items) {
    const alimento = alimentos.get(item.alimentoId)!;
    const baseInv = unidadBase(alimento.unidadInventario);
    const existencia = (restante.get(item.alimentoId) ?? 0) * (baseInv?.factor ?? 1);
    if (existencia > 0 && baseInv?.unidad === item.unidad) {
      const usado = Math.min(existencia, item.cantidad);
      item.cantidad -= usado;
      restante.set(item.alimentoId, (existencia - usado) / (baseInv.factor || 1));
      item.observacion = `Se descontaron ${redondear(usado)} ${item.unidad} del inventario.`;
    }
    if (item.sinDefinir) {
      item.observacion = [item.observacion, 'El catálogo no dice si es perecedero; se programó por semana.'].filter(Boolean).join(' ');
    }
  }

  return {
    items: items
      .map(({ sinDefinir: _s, ...item }) => ({ ...item, cantidad: redondearCompra(item.cantidad, item.unidad) }))
      .filter(item => item.cantidad > 0),
    aCriterio: [...aCriterio].sort(),
    sinCatalogo: [...sinCatalogo].sort(),
  };
}

const redondear = (n: number) => Math.round(n * 100) / 100;

// El precio de referencia está por unidad de inventario del alimento (por ejemplo, por libra).
export function precioEnUnidad(alimento: AlimentoCatalogo, unidad: string): number | null {
  if (alimento.precioRefQ == null || !(Number(alimento.precioRefQ) > 0)) return null;
  const base = unidadBase(alimento.unidadInventario);
  if (!base || base.unidad !== unidad) return null;
  return Math.round((Number(alimento.precioRefQ) / base.factor) * 100) / 100;
}

export const subtotal = (cantidad: number, precio: number | null) =>
  precio == null ? null : Math.round(cantidad * precio * 100) / 100;

export interface ResumenSemana {
  semana: number;
  desde: string;
  hasta: string;
  dias: number;
  presupuestoQ: number;
  comprasQ: number;
  itemsSinPrecio: number;
}

// Presupuesto de cada semana proporcional a sus días; compras según la fecha programada.
export function resumenSemanas(
  dias: DiaPlan[],
  items: { cantidad: number; precioUnitarioQ: number | null; fechaCompra: string }[],
  montoTotalQ: number,
): ResumenSemana[] {
  const ordenados = [...dias].sort((a, b) => a.fecha.localeCompare(b.fecha));
  const semanas = new Map<string, string[]>();
  for (const d of ordenados) semanas.set(lunesDe(d.fecha), [...(semanas.get(lunesDe(d.fecha)) ?? []), d.fecha]);
  const total = ordenados.length || 1;
  return [...semanas.entries()].map(([lunes, fechas], i) => {
    const deLaSemana = items.filter(item => lunesDe(item.fechaCompra) === lunes);
    return {
      semana: i + 1,
      desde: fechas[0],
      hasta: fechas[fechas.length - 1],
      dias: fechas.length,
      presupuestoQ: redondear((montoTotalQ * fechas.length) / total),
      comprasQ: redondear(deLaSemana.reduce((s, item) => s + (subtotal(item.cantidad, item.precioUnitarioQ) ?? 0), 0)),
      itemsSinPrecio: deLaSemana.filter(item => item.precioUnitarioQ == null).length,
    };
  });
}

// Porcentaje del costo con precio que va a agricultura familiar (Ley art. 15 pide al menos 50 %).
export function indicadorAgriculturaFamiliar(
  items: { cantidad: number; precioUnitarioQ: number | null; origenCompra: string }[],
  minimo: number,
) {
  let total = 0;
  let familiar = 0;
  let sinClasificar = 0;
  for (const item of items) {
    const monto = subtotal(item.cantidad, item.precioUnitarioQ);
    if (monto == null) continue;
    total += monto;
    if (item.origenCompra === 'agricultura_familiar') familiar += monto;
    else if (item.origenCompra !== 'procesado') sinClasificar += monto;
  }
  const porcentaje = total > 0 ? Math.round((familiar / total) * 1000) / 10 : 0;
  return {
    porcentaje,
    minimo,
    cumple: total > 0 && porcentaje >= minimo,
    familiarQ: redondear(familiar),
    sinClasificarQ: redondear(sinClasificar),
    totalConPrecioQ: redondear(total),
  };
}

// Proveedores de la escuela que dicen vender ese alimento: primero los acreditados por MAGA,
// luego los del mismo municipio. Solo es sugerencia: la OPF elige (Circular 020-2026).
export function sugerirProveedores(
  alimentoNombre: string,
  proveedores: ProveedorParaSugerir[],
  municipioEscuela: string | null,
  maximo = 3,
): ProveedorParaSugerir[] {
  const palabra = normalizar(alimentoNombre).split(/[^a-zñ0-9]+/).find(p => p.length >= 3);
  if (!palabra) return [];
  const municipio = normalizar(municipioEscuela);
  return proveedores
    .filter(p => normalizar(p.productosQueProvee).includes(palabra))
    .sort((a, b) =>
      Number(b.acreditadoMaga) - Number(a.acreditadoMaga)
      || Number(!!municipio && normalizar(b.municipio) === municipio) - Number(!!municipio && normalizar(a.municipio) === municipio)
      || a.nombre.localeCompare(b.nombre, 'es'))
    .slice(0, maximo);
}
