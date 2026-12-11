import { IsBoolean, IsDateString, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class CreatePeriodoDto {
  @IsInt() @Min(2020) @Max(2100) anio: number;
  @IsString() @MinLength(2) @MaxLength(120) nombre: string;
  @IsDateString() fechaInicio: string;
  @IsDateString() fechaFin: string;
  @IsInt() @Min(1) @Max(366) diasEfectivos: number;
  @IsInt() @Min(0) @Max(100) @IsOptional() minimoAgriculturaFamiliar?: number;
}

export class UpdatePeriodoDto {
  @IsString() @MinLength(2) @MaxLength(120) @IsOptional() nombre?: string;
  @IsDateString() @IsOptional() fechaInicio?: string;
  @IsDateString() @IsOptional() fechaFin?: string;
  @IsInt() @Min(1) @Max(366) @IsOptional() diasEfectivos?: number;
  @IsInt() @Min(0) @Max(100) @IsOptional() minimoAgriculturaFamiliar?: number;
  @IsBoolean() @IsOptional() activo?: boolean;
}
