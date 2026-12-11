// Enlaza los renglones de un menú con el catálogo de alimentos por nombre.
// Si el alimento no existe, lo crea con lo mínimo; la técnico completa precio y clasificación
// en el catálogo. Así el plan, el inventario y las compras hablan del mismo alimento.
import type { Repository } from 'typeorm';
import { Alimento, GrupoAlimentario } from './alimento.entity.js';
import type { MenuRacionItem } from './menu-racion-item.entity.js';
import { normalizar } from '../planificacion/presupuesto.js';
import { unidadBase } from '../planes/plan-automatico.js';

export async function vincularAlimentos(
  alimentoRepo: Repository<Alimento>,
  racionRepo: Repository<MenuRacionItem>,
  renglones: MenuRacionItem[],
): Promise<number> {
  const pendientes = renglones.filter(r => !r.alimentoId && r.alimentoNombre?.trim());
  if (!pendientes.length) return 0;
  const catalogo = await alimentoRepo.find();
  const porNombre = new Map(catalogo.map(a => [normalizar(a.nombre), a]));
  let creados = 0;
  for (const renglon of pendientes) {
    const nombre = renglon.alimentoNombre.trim().replace(/\s+/g, ' ').slice(0, 150);
    const clave = normalizar(nombre);
    let alimento = porNombre.get(clave);
    if (!alimento) {
      alimento = await alimentoRepo.save(alimentoRepo.create({
        nombre: nombre.charAt(0).toUpperCase() + nombre.slice(1),
        grupo: GrupoAlimentario.OTROS,
        kcalPor100g: 0,
        fuenteNutricional: 'Sin datos (creado desde un menú)',
        // La unidad de compra parte de la receta (lb, unidad, paquete…); la técnico la puede cambiar.
        unidadInventario: unidadBase(renglon.unidad)?.unidad ?? 'lb',
      }));
      porNombre.set(clave, alimento);
      creados += 1;
    }
    renglon.alimentoId = alimento.id;
    await racionRepo.update(renglon.id, { alimentoId: alimento.id });
  }
  return creados;
}
