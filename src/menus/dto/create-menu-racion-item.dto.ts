import { IsArray, IsEnum, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export enum OrigenRacion {
  AGRICULTURA_FAMILIAR = 'agricultura_familiar',
  PROCESADO = 'procesado',
  POR_DEFINIR = 'por_definir',
}

export class CreateMenuRacionItemDto {
  @IsString()
  @MaxLength(20)
  opcionCodigo: string;

  @IsString()
  @MaxLength(120)
  grupoBeneficiario: string;

  @IsString()
  @MaxLength(150)
  alimentoNombre: string;

  @IsString()
  @MaxLength(120)
  presentacion: string;

  // 0 se usa para ingredientes "al gusto".
  @IsNumber()
  @Min(0)
  cantidad: number;

  @IsString()
  @MaxLength(20)
  unidad: string;

  @IsEnum(OrigenRacion)
  @IsOptional()
  origenCompra?: OrigenRacion;

  @IsString()
  @IsOptional()
  grupoNutriente?: string;

  @IsUUID()
  @IsOptional()
  alimentoId?: string;

  @IsString()
  @MaxLength(150)
  @IsOptional()
  preparacion?: string;

  @IsInt()
  @Min(1)
  @Max(1000)
  @IsOptional()
  porcionesReceta?: number;
}

export class ReplaceMenuRacionItemsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateMenuRacionItemDto)
  items: CreateMenuRacionItemDto[];

  // Si los renglones vienen de una lectura con IA: su registro y si la técnico los aceptó tal cual o los editó.
  @IsUUID()
  @IsOptional()
  iaRegistroId?: string;

  @IsIn(['aceptada', 'editada'])
  @IsOptional()
  iaDecision?: 'aceptada' | 'editada';
}