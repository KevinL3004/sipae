import { IsString, IsEmail, IsEnum, IsOptional, IsBoolean, MinLength } from 'class-validator';
import { RolUsuario } from '../usuario.entity.js';

// Nombre, apellidos y teléfono se cambian en la persona (/personas/:id).
export class UpdateUserDto {
  @IsEmail()
  @IsOptional()
  correo?: string;

  @IsEnum(RolUsuario)
  @IsOptional()
  rol?: RolUsuario;

  @IsBoolean()
  @IsOptional()
  activo?: boolean;

  @IsString()
  @MinLength(8)
  @IsOptional()
  password?: string;
}
