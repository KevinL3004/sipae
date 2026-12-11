-- Sprint 4: compras. La factura se guarda en la base, la OPF registra la recepción
-- y otra persona verifica o rechaza la compra (con motivo).
-- Se puede correr más de una vez y no borra datos. Pégalo completo en la consola SQL de Neon.
BEGIN;

-- Archivo de la factura (PDF o imagen). Antes se guardaba en el disco del servidor, que se borra en cada despliegue.
ALTER TABLE compras_realizadas ADD COLUMN IF NOT EXISTS factura_contenido BYTEA;
-- Número de autorización de la factura electrónica (FEL), cuando viene del XML.
ALTER TABLE compras_realizadas ADD COLUMN IF NOT EXISTS autorizacion_fel VARCHAR(60);

-- Recepción del producto por la OPF.
ALTER TABLE compras_realizadas ADD COLUMN IF NOT EXISTS recibido_en TIMESTAMPTZ;
ALTER TABLE compras_realizadas ADD COLUMN IF NOT EXISTS recibido_por UUID REFERENCES usuarios(id) ON DELETE RESTRICT;
ALTER TABLE compras_realizadas ADD COLUMN IF NOT EXISTS recepcion_conforme BOOLEAN;
ALTER TABLE compras_realizadas ADD COLUMN IF NOT EXISTS recepcion_observaciones TEXT;

-- Quién verificó o rechazó, cuándo y por qué.
ALTER TABLE compras_realizadas ADD COLUMN IF NOT EXISTS revisado_por UUID REFERENCES usuarios(id) ON DELETE RESTRICT;
ALTER TABLE compras_realizadas ADD COLUMN IF NOT EXISTS revisado_en TIMESTAMPTZ;
ALTER TABLE compras_realizadas ADD COLUMN IF NOT EXISTS motivo_rechazo TEXT;

COMMIT;
