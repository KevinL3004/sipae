import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, Min } from 'class-validator';

export class SugerenciaEscuelasQuery {
  @IsUUID() menuId: string;
  @IsUUID() periodoId: string;

  // Renglones separados por coma, por ejemplo "041,042". Vacío = todos.
  @Matches(/^(\d{3})(,\d{3})*$/, { message: 'Los renglones van separados por coma, por ejemplo 041,042' })
  @IsString()
  @IsOptional()
  renglones?: string;
}

export class ConfirmarAsignacionDto {
  @IsUUID() menuId: string;
  @IsUUID() periodoId: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2000)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  escuelaIds: string[];
}

export class UpdateMontoNivelDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1000) montoDiarioQ: number;
}
