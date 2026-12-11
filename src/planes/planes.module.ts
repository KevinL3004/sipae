import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PlanesController } from './planes.controller.js';
import { PlanesService } from './planes.service.js';
import { PlanDia } from './plan-dia.entity.js';
import { PlanCompra } from '../compras/plan-compra.entity.js';
import { ItemPlanCompra } from '../compras/item-plan-compra.entity.js';
import { AsignacionPresupuesto } from '../compras/asignacion-presupuesto.entity.js';
import { Proveedor } from '../compras/proveedor.entity.js';
import { Periodo } from '../planificacion/periodo.entity.js';
import { MenuRacionItem } from '../menus/menu-racion-item.entity.js';
import { Alimento } from '../menus/alimento.entity.js';
import { Inventario } from '../inventario/inventario.entity.js';
import { UsuarioEscuela } from '../escuelas/usuario-escuela.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([
    PlanDia, PlanCompra, ItemPlanCompra, AsignacionPresupuesto, Proveedor, Periodo,
    MenuRacionItem, Alimento, Inventario, UsuarioEscuela,
  ])],
  controllers: [PlanesController],
  providers: [PlanesService],
})
export class PlanesModule {}
