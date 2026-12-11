import { Matches, IsString, IsInt, IsOptional, IsBoolean, IsUUID, Min } from 'class-validator';
import { EsMatriculaNiveles } from './matricula-niveles.validator.js';

export class UpdateEscuelaDto {
  @IsString() @IsOptional() nombre?: string;
  @IsString() @IsOptional() municipio?: string;
  @IsString() @IsOptional() departamento?: string;
  @IsString() @IsOptional() direccion?: string;
  @IsInt() @Min(0) @IsOptional() matriculaActual?: number;
  @IsBoolean() @IsOptional() activa?: boolean;
  @IsUUID() @IsOptional() tecnicoId?: string;
  @Matches(/^\d{3}$/, { message: 'El renglón debe tener 3 dígitos, por ejemplo 041' }) @IsOptional() renglon?: string;
  @EsMatriculaNiveles() @IsOptional() matriculaNiveles?: Record<string, number>;
}