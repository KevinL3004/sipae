import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PlanificacionController } from './planificacion.controller.js';
import { PlanificacionService } from './planificacion.service.js';
import { Periodo } from './periodo.entity.js';
import { MontoNivel } from './monto-nivel.entity.js';
import { Escuela } from '../escuelas/escuela.entity.js';
import { TecnicoMineduc } from '../escuelas/tecnico-mineduc.entity.js';
import { MenuOficial } from '../menus/menu-oficial.entity.js';
import { AsignacionPresupuesto } from '../compras/asignacion-presupuesto.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([Periodo, MontoNivel, Escuela, TecnicoMineduc, MenuOficial, AsignacionPresupuesto])],
  controllers: [PlanificacionController],
  providers: [PlanificacionService],
})
export class PlanificacionModule {}
