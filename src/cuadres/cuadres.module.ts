import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CuadresService } from './cuadres.service.js';
import { CuadresController } from './cuadres.controller.js';
import { Cuadre } from './cuadre.entity.js';
import { AsignacionPresupuesto } from '../compras/asignacion-presupuesto.entity.js';
import { CompraRealizada } from '../compras/compra-realizada.entity.js';
import { PlanCompra } from '../compras/plan-compra.entity.js';
import { Inventario } from '../inventario/inventario.entity.js';
import { Periodo } from '../planificacion/periodo.entity.js';
import { UsuarioEscuela } from '../escuelas/usuario-escuela.entity.js';
import { Usuario } from '../users/usuario.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Cuadre, AsignacionPresupuesto, CompraRealizada, PlanCompra, Inventario, Periodo, UsuarioEscuela, Usuario,
    ]),
  ],
  providers: [CuadresService],
  controllers: [CuadresController],
})
export class CuadresModule { }
