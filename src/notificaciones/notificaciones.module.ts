import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Notificacion } from './notificacion.entity.js';
import { NotificacionesService } from './notificaciones.service.js';
import { NotificacionesController, TareaAvisosController } from './notificaciones.controller.js';
import { Usuario } from '../users/usuario.entity.js';
import { UsuarioEscuela } from '../escuelas/usuario-escuela.entity.js';
import { PlanCompra } from '../compras/plan-compra.entity.js';
import { CompraRealizada } from '../compras/compra-realizada.entity.js';
import { AsignacionPresupuesto } from '../compras/asignacion-presupuesto.entity.js';

// Global para que compras (y luego el cuadre) puedan avisar sin importar el módulo.
@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([Notificacion, Usuario, UsuarioEscuela, PlanCompra, CompraRealizada, AsignacionPresupuesto]),
  ],
  providers: [NotificacionesService],
  controllers: [NotificacionesController, TareaAvisosController],
  exports: [NotificacionesService],
})
export class NotificacionesModule {}
