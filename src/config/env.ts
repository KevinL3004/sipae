// Valida las variables de entorno al arrancar. Si falta una obligatoria, el servidor no levanta.

const OBLIGATORIAS = [
  'DB_HOST',
  'DB_PORT',
  'DB_USER',
  'DB_PASSWORD',
  'DB_NAME',
  'JWT_SECRET',
] as const;

export function validarEntorno(config: Record<string, unknown>): Record<string, unknown> {
  const faltan = OBLIGATORIAS.filter((clave) => !config[clave]);
  if (faltan.length > 0) {
    throw new Error(`Faltan variables de entorno: ${faltan.join(', ')}`);
  }
  if (String(config.JWT_SECRET).length < 32) {
    throw new Error('JWT_SECRET debe tener al menos 32 caracteres');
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
