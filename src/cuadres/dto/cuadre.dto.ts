import { IsNotEmpty, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class GenerarCuadreDto {
    @IsUUID()
    asignacionId: string;
}

export class ObservarCuadreDto {
    @IsString()
    @IsNotEmpty()
    @MinLength(5, { message: 'Escribe qué hay que corregir (al menos 5 letras)' })
    @MaxLength(2000)
    observaciones: string;
}
