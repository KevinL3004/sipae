import { IsDateString, IsEnum, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { GrupoAlimentario, OrigenAlimento, TipoCompraAlimento } from '../alimento.entity.js';

// Lo que la técnico completa en el catálogo: precio de referencia y clasificación para el plan.
export class UpdateAlimentoDto {
  @IsEnum(GrupoAlimentario) @IsOptional() grupo?: GrupoAlimentario;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(999999) @IsOptional() precioRefQ?: number;
  @IsString() @MaxLength(200) @IsOptional() precioRefFuente?: string;
  @IsDateString() @IsOptional() precioRefFecha?: string;
  @IsString() @MaxLength(120) @IsOptional() precioRefZona?: string;
  @IsEnum(TipoCompraAlimento) @IsOptional() tipoCompra?: TipoCompraAlimento;
  @IsEnum(OrigenAlimento) @IsOptional() origenCompra?: OrigenAlimento;
  @IsInt() @Min(1) @Max(3650) @IsOptional() diasVidaUtil?: number;
  @IsString() @MaxLength(20) @IsOptional() unidadInventario?: string;
}
