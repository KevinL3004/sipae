import { unidadBase } from '../planes/plan-automatico.js';

// Revisa los primeros bytes; el tipo que manda el navegador no basta.
export function tipoArchivoFactura(buf: Buffer): string | null {
    if (buf.length < 12) return null;
    if (buf.subarray(0, 4).toString('latin1') === '%PDF') return 'application/pdf';
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
    if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
    return null;
}

// Pasa lo comprado a la unidad del inventario. Devuelve null si no se pueden comparar.
export function cantidadEnInventario(cantidad: number, unidadCompra: string, unidadInventario: string | null | undefined): number | null {
    const compra = unidadBase(unidadCompra);
    const inventario = unidadBase(unidadInventario || 'lb');
    if (!compra || !inventario || compra.unidad !== inventario.unidad) return null;
    return Math.round((cantidad * compra.factor / inventario.factor) * 1000) / 1000;
}
