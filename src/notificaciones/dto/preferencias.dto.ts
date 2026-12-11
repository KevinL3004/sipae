import { IsBoolean } from 'class-validator';

export class PreferenciasAvisosDto {
  @IsBoolean({ message: 'Indica si quieres recibir avisos por correo' })
  avisosCorreo: boolean;
}
