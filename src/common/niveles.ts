// Niveles educativos que atiende el Programa de Alimentación Escolar.
export const NIVELES = ['inicial', 'preprimaria', 'primaria', 'basico', 'diversificado'] as const;
export type Nivel = (typeof NIVELES)[number];

export function esNivel(valor: unknown): valor is Nivel {
  return typeof valor === 'string' && (NIVELES as readonly string[]).includes(valor);
}
