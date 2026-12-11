import {
    IsUUID, IsDateString, IsNumber,
    IsOptional, IsString, IsArray, IsBoolean,
    ValidateNested, Min, MaxLength, ArrayMinSize, IsNotEmpty
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateItemCompraDto {
    @IsUUID()
    alimentoId: string;

    @IsNumber() @Min(0.001)
    cantidadComprada: number;

    @IsString() @IsNotEmpty() @MaxLength(20)
    unidad: string;

    @IsNumber() @Min(0.01)
    precioUnitarioQ: number;
}

export class CreateCompraDto {
    @IsUUID()
    planId: string;

    @IsUUID()
    @IsOptional()
    proveedorId?: string;

    @IsDateString()
    fechaCompra: string;

    // El total lo calcula el servidor; se acepta para no romper clientes viejos.
    @IsNumber() @IsOptional()
    totalGastadoQ?: number;

    @IsString() @IsOptional() @MaxLength(60) numeroFactura?: string;
    @IsString() @IsOptional() @MaxLength(60) autorizacionFel?: string;
    @IsString() @IsOptional() @MaxLength(1000) observaciones?: string;

    @IsArray() @ArrayMinSize(1)
    @ValidateNested({ each: true })
    @Type(() => CreateItemCompraDto)
    items: CreateItemCompraDto[];
}

export class RecepcionCompraDto {
    @IsBoolean({ message: 'Indica si el producto llegó bien' })
    conforme: boolean;

    @IsString() @IsOptional() @MaxLength(1000)
    observaciones?: string;
}

export class RechazarCompraDto {
    @IsString({ message: 'Escribe el motivo del rechazo' })
    @IsNotEmpty({ message: 'Escribe el motivo del rechazo' })
    @MaxLength(500, { message: 'El motivo puede tener hasta 500 letras' })
    motivo: string;
}
