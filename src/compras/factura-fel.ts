// Lectura del XML de una factura electrónica FEL de la SAT de Guatemala, sin IA.
// El archivo se lee en el servidor y no se guarda; nada sale a otro servicio.
import { XMLParser } from 'fast-xml-parser';

export interface ItemFel {
  linea: number;
  descripcion: string;
  cantidad: number;
  unidad: string;
  precioUnitarioQ: number;
  totalQ: number;
}

export interface FacturaFel {
  tipo: string;
  serie: string | null;
  numero: string | null;
  autorizacion: string | null;
  fecha: string | null;
  moneda: string;
  vendedor: { nombre: string; nit: string | null };
  totalQ: number;
  items: ItemFel[];
}

export class FacturaFelInvalida extends Error {}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  // Sin entidades: el XML de la SAT no las necesita y así no se expanden.
  processEntities: false,
  isArray: nombre => nombre === 'Item',
});

type Nodo = Record<string, unknown>;

// Busca un elemento por nombre en cualquier nivel (el lugar de Certificacion cambia según el certificador).
function buscar(nodo: unknown, nombre: string): Nodo | undefined {
  if (!nodo || typeof nodo !== 'object') return undefined;
  if (Array.isArray(nodo)) {
    for (const n of nodo) {
      const r = buscar(n, nombre);
      if (r) return r;
    }
    return undefined;
  }
  const obj = nodo as Nodo;
  if (nombre in obj) {
    const v = obj[nombre];
    return (Array.isArray(v) ? v[0] : v) as Nodo;
  }
  for (const v of Object.values(obj)) {
    const r = buscar(v, nombre);
    if (r) return r;
  }
  return undefined;
}

function texto(v: unknown): string {
  if (v === undefined || v === null) return '';
  if (typeof v === 'object') return texto((v as Nodo)['#text']);
  return String(v).replace(/\s+/g, ' ').trim();
}

function numero(v: unknown): number {
  const n = Number(texto(v));
  return Number.isFinite(n) ? n : NaN;
}

const NIT_VALIDO = /^[0-9]{1,12}[0-9K]$/;

// Unidades FEL más comunes pasadas a las del catálogo.
const UNIDADES: Record<string, string> = {
  LB: 'lb', LBS: 'lb', LIBRA: 'lb', LIBRAS: 'lb',
  KG: 'kg', KGS: 'kg', KILO: 'kg', KILOS: 'kg',
  L: 'L', LT: 'L', LTS: 'L', LITRO: 'L', LITROS: 'L',
  ML: 'ml', GR: 'g', G: 'g', GRS: 'g',
  UNI: 'unidad', UND: 'unidad', UN: 'unidad', U: 'unidad', UNIDAD: 'unidad', UNIDADES: 'unidad',
  DOC: 'docena', DOCENA: 'docena', QQ: 'quintal', QUINTAL: 'quintal', ARR: 'arroba', ARROBA: 'arroba',
  PAQ: 'paquete', PAQUETE: 'paquete', BOLSA: 'bolsa', CAJA: 'caja',
};

export function unidadCatalogo(unidadFel: string): string {
  const u = unidadFel.trim().toUpperCase();
  return UNIDADES[u] ?? unidadFel.trim().toLowerCase();
}

export function leerFacturaFel(xml: string): FacturaFel {
  if (!xml.trim().startsWith('<') || /<!DOCTYPE|<!ENTITY/i.test(xml)) {
    throw new FacturaFelInvalida('El archivo no es un XML de factura electrónica');
  }
  let doc: unknown;
  try {
    doc = parser.parse(xml);
  } catch {
    throw new FacturaFelInvalida('El archivo XML está dañado o incompleto');
  }

  const generales = buscar(doc, 'DatosGenerales');
  const emisor = buscar(doc, 'Emisor');
  const receptor = buscar(doc, 'Receptor');
  const itemsNodo = buscar(doc, 'Items');
  if (!buscar(doc, 'GTDocumento') || !generales || !emisor || !itemsNodo) {
    throw new FacturaFelInvalida('El XML no parece una factura FEL de la SAT');
  }

  const tipo = texto(generales['@Tipo']).toUpperCase();
  // En la factura especial (FESP) la emite quien compra: el vendedor es el receptor,
  // y suele venir con su DPI. El DPI no se guarda en SIPAE.
  const especial = tipo === 'FESP';
  const vendedorNodo = especial ? receptor : emisor;
  const idVendedor = especial
    ? (texto(receptor?.['@TipoEspecial']).toUpperCase() === 'CUI' ? '' : texto(receptor?.['@IDReceptor']))
    : texto(emisor['@NITEmisor']);
  const nit = idVendedor.replace(/-/g, '').toUpperCase();
  const nombre = especial
    ? texto(vendedorNodo?.['@NombreReceptor'])
    : texto(emisor['@NombreComercial']) || texto(emisor['@NombreEmisor']);

  const items: ItemFel[] = ((itemsNodo['Item'] as Nodo[] | undefined) ?? []).map((item, i) => {
    const cantidad = numero(item['Cantidad']);
    const total = numero(item['Total']);
    let unitario = numero(item['PrecioUnitario']);
    // El precio unitario debe incluir el descuento: se toma del total cuando hay cantidad.
    if (cantidad > 0 && Number.isFinite(total)) unitario = total / cantidad;
    return {
      linea: Number(texto(item['@NumeroLinea'])) || i + 1,
      descripcion: texto(item['Descripcion']).slice(0, 200),
      cantidad: Number.isFinite(cantidad) ? cantidad : 0,
      unidad: unidadCatalogo(texto(item['UnidadMedida'])),
      precioUnitarioQ: Number.isFinite(unitario) ? Math.round(unitario * 10000) / 10000 : 0,
      totalQ: Number.isFinite(total) ? Math.round(total * 100) / 100 : 0,
    };
  });
  if (!items.length) throw new FacturaFelInvalida('La factura no trae productos');

  const autorizacionNodo = buscar(doc, 'NumeroAutorizacion');
  const fecha = texto(generales['@FechaHoraEmision']).slice(0, 10);
  const totales = buscar(doc, 'Totales');
  const granTotal = numero(totales?.['GranTotal']);

  return {
    tipo,
    serie: texto(autorizacionNodo?.['@Serie']) || null,
    numero: texto(autorizacionNodo?.['@Numero']) || null,
    autorizacion: texto(autorizacionNodo) || null,
    fecha: /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : null,
    moneda: texto(generales['@CodigoMoneda']) || 'GTQ',
    vendedor: { nombre: nombre.slice(0, 150), nit: NIT_VALIDO.test(nit) ? nit : null },
    totalQ: Number.isFinite(granTotal)
      ? Math.round(granTotal * 100) / 100
      : Math.round(items.reduce((s, x) => s + x.totalQ, 0) * 100) / 100,
    items,
  };
}

function normalizar(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

// Une cada renglón con un alimento del catálogo cuando el nombre coincide sin dudas.
export function emparejarAlimento(descripcion: string, alimentos: { id: string; nombre: string }[]): string | null {
  const d = ` ${normalizar(descripcion)} `;
  const candidatos = alimentos
    .map(a => ({ id: a.id, nombre: normalizar(a.nombre) }))
    .filter(a => a.nombre && d.includes(` ${a.nombre} `))
    .sort((a, b) => b.nombre.length - a.nombre.length);
  if (!candidatos.length) return null;
  // Si dos alimentos igual de largos coinciden, no se adivina.
  if (candidatos.length > 1 && candidatos[1].nombre.length === candidatos[0].nombre.length) return null;
  return candidatos[0].id;
}
