import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsNumber, IsOptional, IsString, IsUUID,
  Max, MaxLength, Min, ValidateIf, ValidateNested,
} from 'class-validator';

export class GenerarPlanDto {
  @IsUUID() asignacionId: string;
  // Solo si el menú trae recetas para más de un grupo de beneficiarios.
  @IsString() @MaxLength(120) @IsOptional() grupoBeneficiario?: string;
}

export class DiaPlanDto {
  @IsDateString() fecha: string;
  @IsString() @MaxLength(20) opcionCodigo: string;
}

export class DiasPlanDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(366)
  @ValidateNested({ each: true }) @Type(() => DiaPlanDto)
  dias: DiaPlanDto[];
}

export class ActualizarItemPlanDto {
  @IsNumber({ maxDecimalPlaces: 3 }) @Min(0.001) @Max(9999999) @IsOptional() cantidadAComprar?: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(999999) @IsOptional() precioUnitarioQ?: number;
  // null quita el proveedor elegido.
  @ValidateIf((_o, v) => v !== null) @IsUUID() @IsOptional() proveedorId?: string | null;
  @IsDateString() @IsOptional() fechaCompraSugerida?: string;
}
