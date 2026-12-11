import {
  Controller, Get, Post, Patch, Delete,
  Param, Body, Query, UseGuards, ParseUUIDPipe, ForbiddenException
} from '@nestjs/common';
import { UsersService } from './users.service.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { GetUser } from '../auth/decorators/get-user.decorator.js';
import { RolUsuario } from './usuario.entity.js';

interface UsuarioToken { sub: string; rol: string }

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  // GET /api/v1/users
  @Get()
  @Roles('tecnico_mineduc', 'director')
  findAll(@Query('personaId', new ParseUUIDPipe({ optional: true })) personaId?: string) {
    return this.usersService.findAll(personaId);
  }

  // GET /api/v1/users/me
  @Get('me')
  getMe(@GetUser() user: any) {
    return this.usersService.findById(user.sub);
  }

  // GET /api/v1/users/:id
  @Get(':id')
  @Roles('tecnico_mineduc', 'director')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.findById(id);
  }

  // POST /api/v1/users
  @Post()
  @Roles('tecnico_mineduc', 'director')
  create(@Body() dto: CreateUserDto, @GetUser() actor: UsuarioToken) {
    this.validarRolAsignable(actor, dto.rol);
    return this.usersService.crear(dto);
  }

  // PATCH /api/v1/users/:id
  @Patch(':id')
  @Roles('tecnico_mineduc', 'director')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
    @GetUser() actor: UsuarioToken,
  ) {
    if (actor.rol !== RolUsuario.TECNICO) {
      const destino = await this.usersService.findById(id);
      if (destino.rol === RolUsuario.TECNICO) {
        throw new ForbiddenException('No puede modificar a un técnico');
      }
    }
    if (dto.rol) this.validarRolAsignable(actor, dto.rol);
    return this.usersService.actualizar(id, dto);
  }

  // DELETE /api/v1/users/:id
  @Delete(':id')
  @Roles('tecnico_mineduc')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.desactivar(id);
  }

  // Solo el técnico puede crear o asignar el rol de técnico.
  private validarRolAsignable(actor: UsuarioToken, rol: RolUsuario) {
    if (rol === RolUsuario.TECNICO && actor.rol !== RolUsuario.TECNICO) {
      throw new ForbiddenException('No puede asignar el rol de técnico');
    }
  }
}
