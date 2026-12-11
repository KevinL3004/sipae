import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersService } from './users.service.js';
import { UsersController } from './users.controller.js';
import { Usuario } from './usuario.entity.js';
import { PersonasModule } from '../personas/personas.module.js';

@Module({
  imports: [TypeOrmModule.forFeature([Usuario]), PersonasModule],
  providers: [UsersService],
  controllers: [UsersController],
  exports: [UsersService],
})
export class UsersModule {}