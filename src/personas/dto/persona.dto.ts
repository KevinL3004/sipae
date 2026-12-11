import {
  IsString, IsEmail, IsOptional, IsBoolean, MaxLength, MinLength, Matches,
} from 'class-validator';

export class CreatePersonaDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  nombres: string;

  @IsString()
  @MaxLength(100)
  @IsOptional()
  apellidos?: string;

  @Matches(/^[0-9+\- ]{8,20}$/, { message: 'Teléfono no válido' })
  @IsOptional()
  telefono?: string;

  @IsEmail()
  @MaxLength(150)
  @IsOptional()
  correo?: string;
}

export class UpdatePersonaDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  @IsOptional()
  nombres?: string;

  @IsString()
  @MaxLength(100)
  @IsOptional()
  apellidos?: string;

  @Matches(/^[0-9+\- ]{8,20}$/, { message: 'Teléfono no válido' })
  @IsOptional()
  telefono?: string;

  @IsEmail()
  @MaxLength(150)
  @IsOptional()
  correo?: string;

  @IsBoolean()
  @IsOptional()
  activo?: boolean;
}
