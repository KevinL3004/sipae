import {
  IsString, IsEmail, IsEnum, IsOptional, IsUUID, MinLength, MaxLength, Matches, ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { RolUsuario } from '../usuario.entity.js';
import { CreatePersonaDto } from '../../personas/dto/persona.dto.js';

export class CreateUserDto {
  @IsString()
  @MinLength(4)
  @MaxLength(60)
  @Matches(/^[a-zA-Z0-9._-]+$/, { message: 'El usuario solo lleva letras, números, punto, guion y guion bajo' })
  username: string;

  @IsString()
  @MinLength(8)
  password: string;

  /** Correo para recuperar la contraseña. */
  @IsEmail()
  @IsOptional()
  correo?: string;

  @IsEnum(RolUsuario)
  rol: RolUsuario;

  /** Persona existente. Usa esto o `persona`, no ambos. */
  @IsUUID()
  @IsOptional()
  personaId?: string;

  /** Persona nueva que se crea junto con el usuario. */
  @ValidateNested()
  @Type(() => CreatePersonaDto)
  @IsOptional()
  persona?: CreatePersonaDto;
}
