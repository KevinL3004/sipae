-- Sprint 6: cuadre del periodo. Se puede correr más de una vez.
BEGIN;

-- La tabla sigue llamándose liquidaciones; en el sistema es el cuadre.
ALTER TABLE liquidaciones ADD COLUMN IF NOT EXISTS detalle      JSONB;
ALTER TABLE liquidaciones ADD COLUMN IF NOT EXISTS historial    JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE liquidaciones ADD COLUMN IF NOT EXISTS cerrado_por  UUID REFERENCES usuarios(id) ON DELETE RESTRICT;
ALTER TABLE liquidaciones ADD COLUMN IF NOT EXISTS revisado_por UUID REFERENCES usuarios(id) ON DELETE RESTRICT;
ALTER TABLE liquidaciones ADD COLUMN IF NOT EXISTS revisado_en  TIMESTAMPTZ;

-- El total gastado solo se recalcula mientras el cuadre está abierto; al cerrarlo queda congelado.
CREATE OR REPLACE FUNCTION fn_actualizar_liquidacion()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE v_asignacion_id UUID;
BEGIN
    SELECT pc.asignacion_id INTO v_asignacion_id
    FROM planes_compra pc WHERE pc.id = NEW.plan_id;

    UPDATE liquidaciones
    SET total_gastado_q = (
        SELECT COALESCE(SUM(cr.total_gastado_q), 0)
        FROM compras_realizadas cr
        JOIN planes_compra pc ON cr.plan_id = pc.id
        WHERE pc.asignacion_id = v_asignacion_id
          AND cr.estado = 'verificada'
    )
    WHERE asignacion_id = v_asignacion_id
      AND estado IN ('borrador', 'observada');
    RETURN NEW;
END;
$$;

COMMIT;
