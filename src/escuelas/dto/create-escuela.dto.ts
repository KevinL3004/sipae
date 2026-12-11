import { Matches, IsString, IsInt, IsOptional, IsUUID, Min } from 'class-validator';
import { EsMatriculaNiveles } from './matricula-niveles.validator.js';

export class CreateEscuelaDto {
  @IsString()
  codigoMineduc: string;

  @IsString()
  nombre: string;

  @IsString()
  municipio: string;

  @IsString()
  departamento: string;

  @IsString()
  @IsOptional()
  direccion?: string;

  @IsInt()
  @Min(0)
  matriculaActual: number;

  @IsUUID()
  @IsOptional()
  tecnicoId?: string;

  @Matches(/^\d{3}$/, { message: 'El renglón debe tener 3 dígitos, por ejemplo 041' })
  @IsOptional()
  renglon?: string;

  @EsMatriculaNiveles()
  @IsOptional()
  matriculaNiveles?: Record<string, number>;
}