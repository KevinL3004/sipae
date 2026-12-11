import { IsBoolean, IsString, IsOptional, IsUUID, MaxLength } from 'class-validator';

export class CreateProveedorDto {
    @IsUUID()
    escuelaId: string;

    @IsString()
    nombre: string;

    @IsString() @IsOptional() contacto?: string;
    @IsString() @IsOptional() telefono?: string;
    @IsString() @IsOptional() nit?: string;
    @IsString() @IsOptional() productosQueProvee?: string;
    @IsBoolean() @IsOptional() acreditadoMaga?: boolean;
    @IsString() @MaxLength(100) @IsOptional() municipio?: string;
}