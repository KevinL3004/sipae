import { registerDecorator, ValidationOptions } from 'class-validator';
import { esNivel } from '../../common/niveles.js';

// Acepta { nivel: enteroNoNegativo } sólo con niveles conocidos.
export function EsMatriculaNiveles(opciones?: ValidationOptions) {
  return (objeto: object, propiedad: string) => registerDecorator({
    name: 'esMatriculaNiveles',
    target: objeto.constructor,
    propertyName: propiedad,
    options: { message: 'La matrícula por nivel debe usar niveles válidos y cantidades enteras de 0 o más', ...opciones },
    validator: {
      validate(valor: unknown) {
        if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) return false;
        return Object.entries(valor).every(([nivel, cantidad]) =>
          esNivel(nivel) && Number.isInteger(cantidad) && (cantidad as number) >= 0 && (cantidad as number) <= 100000);
      },
    },
  });
}
