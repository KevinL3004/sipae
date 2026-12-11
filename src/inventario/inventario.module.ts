import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InventarioService } from './inventario.service.js';
import { InventarioController } from './inventario.controller.js';
import { Inventario } from './inventario.entity.js';
import { MovimientoInventario } from './movimiento-inventario.entity.js';
import { UsuarioEscuela } from '../escuelas/usuario-escuela.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([Inventario, MovimientoInventario, UsuarioEscuela])],
  providers: [InventarioService],
  controllers: [InventarioController],
  exports: [InventarioService],
})
export class InventarioModule {}