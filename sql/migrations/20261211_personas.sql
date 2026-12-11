-- Sprint 1: personas y usuarios.
-- Una persona tiene uno o más usuarios; cada usuario pertenece a una sola persona.
-- Se puede correr más de una vez. Pégalo completo en la consola SQL de Neon.
BEGIN;

CREATE TABLE IF NOT EXISTS personas (
    id              UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    nombres         VARCHAR(100) NOT NULL,
    apellidos       VARCHAR(100) NOT NULL DEFAULT '',
    telefono        VARCHAR(20),
    correo          VARCHAR(150),
    activo          BOOLEAN      NOT NULL DEFAULT TRUE,
    creado_en       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    actualizado_en  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_personas_nombre ON personas(apellidos, nombres);

ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS persona_id UUID REFERENCES personas(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_usuarios_persona ON usuarios(persona_id);

-- Usuarios existentes: una persona por usuario, con su nombre completo en "nombres".
-- Después se puede separar el apellido desde la pantalla de Personas.
DO $$
DECLARE u RECORD; p UUID;
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_name = 'usuarios' AND column_name = 'nombre_completo') THEN
        FOR u IN SELECT id, nombre_completo, correo FROM usuarios WHERE persona_id IS NULL LOOP
            INSERT INTO personas (nombres, correo) VALUES (u.nombre_completo, u.correo) RETURNING id INTO p;
            UPDATE usuarios SET persona_id = p WHERE id = u.id;
        END LOOP;
    END IF;
END $$;

ALTER TABLE usuarios ALTER COLUMN persona_id SET NOT NULL;

-- La vista usaba usuarios.nombre_completo; ahora toma el nombre de la persona.
DROP VIEW IF EXISTS v_resumen_liquidaciones;
ALTER TABLE usuarios DROP COLUMN IF EXISTS nombre_completo;
CREATE VIEW v_resumen_liquidaciones AS
SELECT
    e.nombre            AS escuela,
    e.codigo_mineduc,
    l.periodo_inicio,
    l.periodo_fin,
    l.total_asignado_q,
    l.total_gastado_q,
    l.saldo_q,
    l.estado,
    TRIM(p.nombres || ' ' || p.apellidos) AS generado_por,
    l.enviado_en
FROM liquidaciones l
JOIN escuelas e ON l.escuela_id   = e.id
JOIN usuarios u ON l.generado_por = u.id
JOIN personas p ON u.persona_id   = p.id;

COMMIT;
