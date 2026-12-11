import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IaService } from './ia.service.js';
import { IaRegistro } from './ia-registro.entity.js';
import { IaController } from './ia.controller.js';

@Module({
  imports: [TypeOrmModule.forFeature([IaRegistro])],
  controllers: [IaController],
  providers: [IaService],
  exports: [IaService, TypeOrmModule],
})
export class IaModule {}
