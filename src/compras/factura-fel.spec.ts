import { describe, expect, it } from 'vitest';
import { emparejarAlimento, leerFacturaFel, unidadCatalogo } from './factura-fel.js';

const item = (linea: number, desc: string, cant: string, um: string, pu: string, total: string, desc0 = '0') => `
  <dte:Item BienOServicio="B" NumeroLinea="${linea}">
    <dte:Cantidad>${cant}</dte:Cantidad><dte:UnidadMedida>${um}</dte:UnidadMedida>
    <dte:Descripcion>${desc}</dte:Descripcion><dte:PrecioUnitario>${pu}</dte:PrecioUnitario>
    <dte:Precio>${total}</dte:Precio><dte:Descuento>${desc0}</dte:Descuento><dte:Total>${total}</dte:Total>
  </dte:Item>`;

const factura = (tipo: string, emisor: string, receptor: string, items: string) => `<?xml version="1.0" encoding="UTF-8"?>
<dte:GTDocumento xmlns:dte="http://www.sat.gob.gt/dte/fel/0.2.0" Version="0.1"><dte:SAT ClaseDocumento="dte"><dte:DTE ID="DatosCertificados">
<dte:DatosEmision ID="DatosEmision">
  <dte:DatosGenerales CodigoMoneda="GTQ" FechaHoraEmision="2027-02-03T10:15:00-06:00" Tipo="${tipo}"/>
  ${emisor}${receptor}
  <dte:Items>${items}</dte:Items>
  <dte:Totales><dte:GranTotal>355.00</dte:GranTotal></dte:Totales>
</dte:DatosEmision>
<dte:Certificacion><dte:NITCertificador>12521337</dte:NITCertificador>
  <dte:NumeroAutorizacion Numero="1234567890" Serie="A1B2C3D4">A1B2C3D4-4996-02D2-A1B2-C3D4E5F60718</dte:NumeroAutorizacion>
</dte:Certificacion></dte:DTE></dte:SAT></dte:GTDocumento>`;

describe('factura FEL', () => {
  it('lee vendedor, número, fecha, total y renglones de una factura', () => {
    const xml = factura('FPEQ',
      '<dte:Emisor AfiliacionIVA="PEQ" NITEmisor="1234567-K" NombreComercial="Abarrotería La Esperanza" NombreEmisor="Ana López"/>',
      '<dte:Receptor IDReceptor="9876543" NombreReceptor="OPF Escuela Aldea X"/>',
      item(1, 'Frijol negro', '25', 'LB', '7.00', '175.00') + item(2, 'ARROZ blanco precocido', '20', 'LBS', '10.00', '180.00', '20'));
    const f = leerFacturaFel(xml);
    expect(f).toMatchObject({
      tipo: 'FPEQ', serie: 'A1B2C3D4', numero: '1234567890', fecha: '2027-02-03', totalQ: 355,
      vendedor: { nombre: 'Abarrotería La Esperanza', nit: '1234567K' },
    });
    expect(f.autorizacion).toBe('A1B2C3D4-4996-02D2-A1B2-C3D4E5F60718');
    expect(f.items[0]).toMatchObject({ descripcion: 'Frijol negro', cantidad: 25, unidad: 'lb', precioUnitarioQ: 7 });
    // con descuento, el precio sale del total: 180 / 20
    expect(f.items[1]).toMatchObject({ unidad: 'lb', precioUnitarioQ: 9 });
  });

  it('en la factura especial el vendedor es el receptor y no se guarda su DPI', () => {
    const xml = factura('FESP',
      '<dte:Emisor NITEmisor="9876543" NombreEmisor="OPF Escuela Aldea X"/>',
      '<dte:Receptor IDReceptor="2263175360101" NombreReceptor="Juan Pérez" TipoEspecial="CUI"/>',
      item(1, 'Güisquil', '30', 'UNI', '1.50', '45.00'));
    const f = leerFacturaFel(xml);
    expect(f.vendedor).toEqual({ nombre: 'Juan Pérez', nit: null });
    expect(JSON.stringify(f)).not.toContain('2263175360101');
  });

  it('rechaza archivos que no son una factura FEL o traen entidades', () => {
    expect(() => leerFacturaFel('hola')).toThrow(/no es un XML/);
    expect(() => leerFacturaFel('<a><b/></a>')).toThrow(/no parece una factura FEL/);
    expect(() => leerFacturaFel('<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><x>&e;</x>')).toThrow();
  });

  it('une renglones con el catálogo solo cuando el nombre coincide sin dudas', () => {
    const catalogo = [{ id: 'a1', nombre: 'Frijol negro' }, { id: 'a2', nombre: 'Arroz' }, { id: 'a3', nombre: 'Frijol' }];
    expect(emparejarAlimento('FRIJOL NEGRO DE 1 LB', catalogo)).toBe('a1');
    expect(emparejarAlimento('Arroz blanco precocido', catalogo)).toBe('a2');
    expect(emparejarAlimento('Azúcar', catalogo)).toBeNull();
    expect(unidadCatalogo('QQ')).toBe('quintal');
  });
});
