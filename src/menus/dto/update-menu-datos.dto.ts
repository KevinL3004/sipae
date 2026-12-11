import { ArrayUnique, IsArray, IsDateString, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { NIVELES } from '../../common/niveles.js';

// Datos del menú que la técnico revisa después de subir el documento (sólo en borrador).
export class UpdateMenuDatosDto {
  @IsString() @MaxLength(200) @IsOptional() nombre?: string;
  @IsString() @IsOptional() descripcion?: string;
  @IsDateString() @IsOptional() fechaInicio?: string;
  @IsDateString() @IsOptional() fechaFin?: string;
  @IsString() @MaxLength(100) @IsOptional() departamento?: string;

  @IsArray()
  @ArrayUnique()
  @IsIn([...NIVELES], { each: true })
  @IsOptional()
  niveles?: string[];
}

export class DecisionIaDto {
  @IsIn(['rechazada'])
  decision: 'rechazada';
}
