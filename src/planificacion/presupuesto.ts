// Cálculos de la sugerencia de escuelas. No usa IA: son filtros y una multiplicación.
// Monto = Σ por nivel del menú (inscritos del nivel × monto diario del nivel) × días efectivos.

export interface EscuelaParaSugerir {
  id: string;
  nombre: string;
  codigoMineduc: string;
  municipio: string;
  departamento: string;
  renglon: string | null;
  matriculaNiveles: Record<string, number> | null;
}

export interface Criterios {
  renglones: string[];
  departamento: string | null;
  niveles: string[];
}

export interface EscuelaSugerida {
  escuela: EscuelaParaSugerir;
  inscritos: number;
  montoQ: number;
}

export interface EscuelaIncompleta {
  escuela: EscuelaParaSugerir;
  falta: string;
}

export function normalizar(texto: string | null | undefined): string {
  return (texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
}

export function inscritosEnNiveles(matricula: Record<string, number> | null, niveles: string[]): number {
  return niveles.reduce((total, nivel) => total + (Number(matricula?.[nivel]) || 0), 0);
}

export function montoAsignacion(
  matricula: Record<string, number> | null,
  niveles: string[],
  montos: Record<string, number>,
  diasEfectivos: number,
): number {
  const diario = niveles.reduce((total, nivel) => total + (Number(matricula?.[nivel]) || 0) * (montos[nivel] ?? 0), 0);
  return Math.round(diario * diasEfectivos * 100) / 100;
}

// Separa las escuelas que cumplen los criterios de las que no se pueden evaluar por falta de datos.
export function sugerirEscuelas(
  escuelas: EscuelaParaSugerir[],
  criterios: Criterios,
  montos: Record<string, number>,
  diasEfectivos: number,
): { sugeridas: EscuelaSugerida[]; incompletas: EscuelaIncompleta[] } {
  const departamento = normalizar(criterios.departamento);
  const sugeridas: EscuelaSugerida[] = [];
  const incompletas: EscuelaIncompleta[] = [];
  for (const escuela of escuelas) {
    if (departamento && normalizar(escuela.departamento) !== departamento) continue;
    if (criterios.renglones.length && !escuela.renglon) {
      incompletas.push({ escuela, falta: 'renglón' });
      continue;
    }
    if (criterios.renglones.length && !criterios.renglones.includes(escuela.renglon!)) continue;
    const matricula = escuela.matriculaNiveles ?? {};
    if (!Object.keys(matricula).length) {
      incompletas.push({ escuela, falta: 'matrícula por nivel' });
      continue;
    }
    const inscritos = inscritosEnNiveles(matricula, criterios.niveles);
    if (inscritos <= 0) continue;
    sugeridas.push({ escuela, inscritos, montoQ: montoAsignacion(matricula, criterios.niveles, montos, diasEfectivos) });
  }
  sugeridas.sort((a, b) => a.escuela.nombre.localeCompare(b.escuela.nombre, 'es'));
  return { sugeridas, incompletas };
}
