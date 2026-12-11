-- Sprint 3: plan automático de la OPF (días, cantidades, calendario de compras,
-- proveedores sugeridos, presupuesto por semana e indicador de agricultura familiar).
-- Se puede correr más de una vez y no borra datos. Pégalo completo en la consola SQL de Neon.
BEGIN;

-- Qué menú toca cada día del plan. La OPF puede cambiar el menú de un día o quitar el día.
CREATE TABLE IF NOT EXISTS plan_dias (
    id            UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
    plan_id       UUID        NOT NULL REFERENCES planes_compra(id) ON DELETE CASCADE,
    fecha         DATE        NOT NULL,
    opcion_codigo VARCHAR(20) NOT NULL,
    CONSTRAINT uq_plan_dia UNIQUE (plan_id, fecha)
);
CREATE INDEX IF NOT EXISTS idx_plan_dias_plan ON plan_dias(plan_id);

-- Un plan puede ser de un solo día (antes pedía al menos dos fechas distintas).
ALTER TABLE planes_compra DROP CONSTRAINT IF EXISTS chk_semana_plan;
ALTER TABLE planes_compra ADD CONSTRAINT chk_semana_plan CHECK (semana_fin >= semana_inicio);
-- Grupo de beneficiarios del menú que usa el plan, cuando el menú trae más de uno.
ALTER TABLE planes_compra ADD COLUMN IF NOT EXISTS grupo_beneficiario VARCHAR(120);

-- Un mismo alimento se puede comprar varias veces (los perecederos, cada semana).
ALTER TABLE items_plan_compra DROP CONSTRAINT IF EXISTS uq_item_plan;
-- Proveedor que eligió la OPF para ese producto y origen (agricultura familiar o procesado).
ALTER TABLE items_plan_compra ADD COLUMN IF NOT EXISTS proveedor_id UUID REFERENCES proveedores(id) ON DELETE SET NULL;
ALTER TABLE items_plan_compra ADD COLUMN IF NOT EXISTS origen_compra VARCHAR(30) NOT NULL DEFAULT 'por_definir';

-- Proveedores: acreditado por MAGA como agricultor familiar y municipio, para sugerir primero los de la zona.
ALTER TABLE proveedores ADD COLUMN IF NOT EXISTS acreditado_maga BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE proveedores ADD COLUMN IF NOT EXISTS municipio VARCHAR(100);

-- Mínimo de agricultura familiar por periodo. La Ley (art. 15) pide 50 %; los menús 2026 piden 70 %.
ALTER TABLE periodos ADD COLUMN IF NOT EXISTS minimo_agricultura_familiar SMALLINT NOT NULL DEFAULT 50;
ALTER TABLE periodos DROP CONSTRAINT IF EXISTS chk_periodo_minimo_af;
ALTER TABLE periodos ADD CONSTRAINT chk_periodo_minimo_af CHECK (minimo_agricultura_familiar BETWEEN 0 AND 100);

COMMIT;
