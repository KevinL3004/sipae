import {
  Controller, Get, Post, Patch, Param, Body, Query, UseGuards, ParseUUIDPipe, ForbiddenException,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { GetUser } from '../auth/decorators/get-user.decorator.js';
import { PersonasService } from './personas.service.js';
import { CreatePersonaDto, UpdatePersonaDto } from './dto/persona.dto.js';

interface UsuarioToken { sub: string; rol: string }

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('tecnico_mineduc', 'director')
@Controller('personas')
export class PersonasController {
  constructor(private readonly personas: PersonasService) { }

  // GET /api/v1/personas?q=texto
  @Get()
  findAll(@Query('q') q?: string) {
    return this.personas.findAll(q);
  }

  // GET /api/v1/personas/:id  (incluye sus usuarios)
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.personas.findById(id);
  }

  // POST /api/v1/personas
  @Post()
  create(@Body() dto: CreatePersonaDto) {
    return this.personas.crear(dto);
  }

  // PATCH /api/v1/personas/:id
  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePersonaDto,
    @GetUser() actor: UsuarioToken,
  ) {
    if (actor.rol !== 'tecnico_mineduc' && await this.personas.tieneUsuarioTecnico(id)) {
      throw new ForbiddenException('No puede modificar a un técnico');
    }
    return this.personas.actualizar(id, dto);
  }
}
