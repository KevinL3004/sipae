import PDFDocument from 'pdfkit';
import { crearXlsx, type Celda } from './xlsx.js';
import { ETIQUETA_ESTADO_ALIMENTO, type ResultadoCuadre } from './cuadre-calculo.js';

// PDF y Excel del cuadre, y el mural de transparencia. Todo sale del cuadre calculado; sin IA.

export interface EstadoArchivo {
  estado: string;
  cerradoPor?: string | null;
  enviadoEn?: Date | string | null;
}

export const ETIQUETA_ESTADO_CUADRE: Record<string, string> = {
  borrador: 'Borrador (sin cerrar)',
  enviada: 'Cerrado y enviado a la técnico',
  aprobada: 'Recibido por la técnico',
  observada: 'Devuelto con observaciones',
};

export function fechaCorta(fecha: string | Date | null | undefined): string {
  if (!fecha) return '';
  if (fecha instanceof Date) {
    return fecha.toLocaleDateString('es-GT', { timeZone: 'America/Guatemala', day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  const [a, m, d] = fecha.slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}

export function q(monto: number): string {
  return `Q${monto.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const cant = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 3 });

export function nombreArchivo(c: ResultadoCuadre, tipo: 'cuadre' | 'mural', ext: 'pdf' | 'xlsx'): string {
  const codigo = c.escuela.codigoMineduc.replace(/[^A-Za-z0-9-]/g, '');
  return `${tipo}-${codigo}-${c.periodo.inicio}.${ext}`;
}

function aBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const partes: Buffer[] = [];
    doc.on('data', (p: Buffer) => partes.push(p));
    doc.on('end', () => resolve(Buffer.concat(partes)));
    doc.on('error', reject);
    doc.end();
  });
}

function titulo(doc: PDFKit.PDFDocument, texto: string) {
  doc.moveDown(0.6).font('Helvetica-Bold').fontSize(12).fillColor('#000').text(texto).moveDown(0.3);
  doc.font('Helvetica').fontSize(9);
}

function tabla(doc: PDFKit.PDFDocument, encabezado: string[], filas: string[][], anchos: (number | '*')[]) {
  const x = doc.page.margins.left;
  doc.x = x;
  // Los tipos de @types/pdfkit van atrás de pdfkit 0.21 (no conocen font en las celdas).
  doc.table({
    columnStyles: anchos,
    defaultStyle: { border: 0.5, borderColor: '#999999', padding: 3, font: { size: 8.5 } },
    rowStyles: (i: number) => (i === 0 ? { font: { src: 'Helvetica-Bold', size: 8.5 }, backgroundColor: '#eeeeee' } : {}),
    headerRows: 1,
    data: [encabezado, ...filas],
  } as any);
  doc.x = x;
}

export function pdfCuadre(c: ResultadoCuadre, estado: EstadoArchivo): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'LETTER', margin: 40, info: { Title: `Cuadre ${c.escuela.nombre}`, Author: 'SIPAE' } });
  const t = c.totales;

  doc.font('Helvetica-Bold').fontSize(15).text('Cuadre del periodo — Alimentación Escolar');
  doc.font('Helvetica').fontSize(10)
    .text(`${c.escuela.nombre} (código ${c.escuela.codigoMineduc}), ${c.escuela.municipio}, ${c.escuela.departamento}`)
    .text(`Periodo: ${fechaCorta(c.periodo.inicio)} al ${fechaCorta(c.periodo.fin)}${c.periodo.diasEfectivos ? ` · ${c.periodo.diasEfectivos} días efectivos` : ''} · ${c.estudiantes} estudiantes`)
    .text(`Estado: ${ETIQUETA_ESTADO_CUADRE[estado.estado] ?? estado.estado}${estado.cerradoPor ? ` · cerró ${estado.cerradoPor}` : ''}${estado.enviadoEn ? ` el ${fechaCorta(new Date(estado.enviadoEn))}` : ''}`)
    .fillColor('#555').fontSize(8).text(`Calculado el ${fechaCorta(new Date(c.generadoEn))}`).fillColor('#000');

  titulo(doc, 'Resumen');
  tabla(doc, ['Concepto', 'Monto'], [
    ['Asignado', q(t.asignadoQ)],
    ['Planificado', q(t.planificadoQ)],
    ['Gastado (compras verificadas)', q(t.gastadoQ)],
    ['Por verificar', q(t.porVerificarQ)],
    ['Rechazado (no cuenta)', q(t.rechazadoQ)],
    ['Saldo', q(t.saldoQ)],
    ['Ejecución', `${t.ejecucionPct} %`],
    ['Agricultura familiar', `${c.agriculturaFamiliar.porcentaje} % (${q(c.agriculturaFamiliar.familiarQ)}); mínimo ${c.agriculturaFamiliar.minimo} %`],
  ], ['*', 180]);

  if (c.bloqueos.length || c.alertas.length) {
    titulo(doc, 'Avisos');
    for (const a of [...c.bloqueos, ...c.alertas]) doc.text(`• ${a}`);
  }

  titulo(doc, `Facturas (${c.facturas.length})`);
  if (c.facturas.length) {
    tabla(doc, ['Fecha', 'Proveedor', 'NIT', 'Factura', 'Autorización FEL', 'Archivo', 'Monto'],
      c.facturas.map(f => [fechaCorta(f.fecha), f.proveedor + (f.acreditadoMaga ? ' (AF)' : ''), f.nit ?? '', f.numero ?? 'Sin número',
        f.autorizacionFel ?? '', f.archivo ? 'Sí' : 'No', q(f.totalQ)]),
      [52, '*', 58, 62, 92, 36, 62]);
    doc.fontSize(7.5).fillColor('#555').text('(AF) proveedor acreditado por MAGA como agricultor familiar.').fillColor('#000').fontSize(9);
  } else {
    doc.text('No hay compras verificadas.');
  }

  titulo(doc, 'Por proveedor');
  if (c.proveedores.length) {
    tabla(doc, ['Proveedor', 'NIT', 'Agricultura familiar', 'Compras', 'Total'],
      c.proveedores.map(p => [p.proveedor, p.nit ?? '', p.acreditadoMaga ? 'Sí' : 'No', String(p.compras), q(p.totalQ)]),
      ['*', 70, 90, 50, 70]);
  } else {
    doc.text('Sin compras.');
  }

  titulo(doc, 'Alimentos: planificado y comprado');
  if (c.alimentos.length) {
    tabla(doc, ['Alimento', 'Unidad', 'Planificado', 'Comprado', 'Diferencia', 'Gastado', 'Estado'],
      c.alimentos.map(a => [a.alimento, a.unidad, cant(a.planificado), cant(a.comprado), cant(a.diferencia), q(a.gastadoQ), ETIQUETA_ESTADO_ALIMENTO[a.estado]]),
      ['*', 50, 60, 60, 60, 62, 80]);
  } else {
    doc.text('Sin plan ni compras.');
  }

  titulo(doc, 'Inventario al calcular (sobrantes en bodega)');
  if (c.inventario.length) {
    tabla(doc, ['Alimento', 'Existencia', 'Unidad'], c.inventario.map(i => [i.alimento, cant(i.existencia), i.unidad]), ['*', 90, 90]);
  } else {
    doc.text('Sin existencias registradas.');
  }

  return aBuffer(doc);
}

// Mural de transparencia: lo que la OPF pega en la escuela. Las firmas son en papel.
export function pdfMural(c: ResultadoCuadre): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'LETTER', layout: 'landscape', margin: 40, info: { Title: `Mural de transparencia ${c.escuela.nombre}`, Author: 'SIPAE' } });
  const t = c.totales;

  doc.font('Helvetica-Bold').fontSize(20).text('Mural de transparencia', { align: 'center' });
  doc.font('Helvetica').fontSize(12).text('Programa de Alimentación Escolar', { align: 'center' }).moveDown(0.6);

  doc.fontSize(11)
    .text(`Escuela: ${c.escuela.nombre}   ·   Código: ${c.escuela.codigoMineduc}   ·   ${c.escuela.municipio}, ${c.escuela.departamento}`)
    .text(`Periodo: ${fechaCorta(c.periodo.inicio)} al ${fechaCorta(c.periodo.fin)}   ·   Estudiantes beneficiados: ${c.estudiantes}`)
    .moveDown(0.5);

  tabla(doc, ['Monto recibido', 'Total gastado', 'Saldo'], [[q(t.asignadoQ), q(t.gastadoQ), q(t.saldoQ)]], ['*', '*', '*']);

  titulo(doc, 'Facturas por proveedor');
  if (c.facturas.length) {
    tabla(doc, ['Proveedor', 'NIT', 'Factura', 'Fecha', 'Monto'],
      c.facturas.map(f => [f.proveedor, f.nit ?? '', f.numero ?? 'Sin número', fechaCorta(f.fecha), q(f.totalQ)]),
      ['*', 90, 110, 70, 90]);
    doc.font('Helvetica-Bold').fontSize(10).text(`Total: ${q(t.gastadoQ)}`, { align: 'right' }).font('Helvetica');
  } else {
    doc.text('No hay compras verificadas en este periodo.');
  }

  // Firmas al pie; si no caben, en una página nueva.
  if (doc.y > doc.page.height - doc.page.margins.bottom - 90) doc.addPage();
  const y = doc.page.height - doc.page.margins.bottom - 60;
  const ancho = 220;
  const izq = doc.page.margins.left + 40;
  const der = doc.page.width - doc.page.margins.right - 40 - ancho;
  doc.lineWidth(0.8);
  for (const [x, rol] of [[izq, 'Presidente de la OPF'], [der, 'Tesorero de la OPF']] as const) {
    doc.moveTo(x, y).lineTo(x + ancho, y).stroke();
    doc.fontSize(10).text(rol, x, y + 5, { width: ancho, align: 'center' });
  }
  return aBuffer(doc);
}

export function excelCuadre(c: ResultadoCuadre, estado: EstadoArchivo): Buffer {
  const t = c.totales;
  const n = (s: string): Celda => ({ valor: s, estilo: 'negrita' });
  const m = (v: number): Celda => ({ valor: v, estilo: 'moneda' });
  const k = (v: number): Celda => ({ valor: v, estilo: 'cantidad' });

  const resumen: Celda[][] = [
    [n('Cuadre del periodo — Alimentación Escolar')],
    ['Escuela', c.escuela.nombre],
    ['Código', c.escuela.codigoMineduc],
    ['Municipio', `${c.escuela.municipio}, ${c.escuela.departamento}`],
    ['Periodo', `${fechaCorta(c.periodo.inicio)} al ${fechaCorta(c.periodo.fin)}`],
    ['Días efectivos', c.periodo.diasEfectivos],
    ['Estudiantes', c.estudiantes],
    ['Estado', ETIQUETA_ESTADO_CUADRE[estado.estado] ?? estado.estado],
    ['Cerró', estado.cerradoPor ?? ''],
    ['Calculado', fechaCorta(new Date(c.generadoEn))],
    [],
    [n('Concepto'), n('Monto')],
    ['Asignado', m(t.asignadoQ)],
    ['Planificado', m(t.planificadoQ)],
    ['Gastado (compras verificadas)', m(t.gastadoQ)],
    ['Por verificar', m(t.porVerificarQ)],
    ['Rechazado (no cuenta)', m(t.rechazadoQ)],
    [n('Saldo'), { valor: t.saldoQ, estilo: 'moneda_negrita' }],
    ['Ejecución', { valor: t.ejecucionPct / 100, estilo: 'porcentaje' }],
    [],
    [n('Agricultura familiar')],
    ['Comprado a agricultores familiares', m(c.agriculturaFamiliar.familiarQ)],
    ['Porcentaje', { valor: c.agriculturaFamiliar.porcentaje / 100, estilo: 'porcentaje' }],
    ['Mínimo', { valor: c.agriculturaFamiliar.minimo / 100, estilo: 'porcentaje' }],
    ['Cumple', c.agriculturaFamiliar.cumple ? 'Sí' : 'No'],
  ];
  if (c.bloqueos.length || c.alertas.length) {
    resumen.push([], [n('Avisos')], ...[...c.bloqueos, ...c.alertas].map(a => [a] as Celda[]));
  }

  return crearXlsx([
    { nombre: 'Resumen', filas: resumen, anchos: [36, 50] },
    {
      nombre: 'Facturas',
      anchos: [12, 34, 14, 18, 40, 10, 10, 14],
      filas: [
        ['Fecha', 'Proveedor', 'NIT', 'Factura', 'Autorización FEL', 'Agricultura familiar', 'Archivo', 'Monto'].map(n),
        ...c.facturas.map(f => [fechaCorta(f.fecha), f.proveedor, f.nit, f.numero ?? 'Sin número', f.autorizacionFel,
          f.acreditadoMaga ? 'Sí' : 'No', f.archivo ? 'Sí' : 'No', m(f.totalQ)]),
        [null, null, null, null, null, null, n('Total'), { valor: t.gastadoQ, estilo: 'moneda_negrita' }],
      ],
    },
    {
      nombre: 'Por proveedor',
      anchos: [34, 14, 20, 10, 14],
      filas: [
        ['Proveedor', 'NIT', 'Agricultura familiar', 'Compras', 'Total'].map(n),
        ...c.proveedores.map(p => [p.proveedor, p.nit, p.acreditadoMaga ? 'Sí' : 'No', p.compras, m(p.totalQ)]),
      ],
    },
    {
      nombre: 'Alimentos',
      anchos: [28, 10, 12, 12, 12, 14, 14, 18],
      filas: [
        ['Alimento', 'Unidad', 'Planificado', 'Comprado', 'Diferencia', 'Planificado Q', 'Gastado Q', 'Estado'].map(n),
        ...c.alimentos.map(a => [a.alimento, a.unidad, k(a.planificado), k(a.comprado), k(a.diferencia),
          m(a.planificadoQ), m(a.gastadoQ), ETIQUETA_ESTADO_ALIMENTO[a.estado]]),
      ],
    },
    {
      nombre: 'Inventario',
      anchos: [28, 12, 12],
      filas: [['Alimento', 'Existencia', 'Unidad'].map(n), ...c.inventario.map(i => [i.alimento, k(i.existencia), i.unidad])],
    },
  ]);
}
