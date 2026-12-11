// Valida las variables de entorno al arrancar. Si falta una obligatoria, el servidor no levanta.

const OBLIGATORIAS = [
  'DB_HOST',
  'DB_PORT',
  'DB_USER',
  'DB_PASSWORD',
  'DB_NAME',
  'JWT_SECRET',
  'JWT_REFRESH_SECRET',
] as const;

export function validarEntorno(config: Record<string, unknown>): Record<string, unknown> {
  const faltan = OBLIGATORIAS.filter((clave) => !config[clave]);
  if (faltan.length > 0) {
    throw new Error(`Faltan variables de entorno: ${faltan.join(', ')}`);
  }
  for (const clave of ['JWT_SECRET', 'JWT_REFRESH_SECRET'] as const) {
    if (String(config[clave]).length < 32) {
      throw new Error(`${clave} debe tener al menos 32 caracteres`);
    }
  }
  if (config.JWT_SECRET === config.JWT_REFRESH_SECRET) {
    throw new Error('JWT_SECRET y JWT_REFRESH_SECRET deben ser distintos');
  }
  return config;
}

// Orígenes permitidos para CORS, separados por coma en FRONTEND_URL.
export function origenesPermitidos(valor: string | undefined): string[] {
  return (valor ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}
