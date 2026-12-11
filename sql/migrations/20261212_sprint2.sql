-- Sprint 2: periodos, montos por nivel, documentos guardados en la base, lectura con IA
-- y sugerencia de escuelas por renglón.
-- Se puede correr más de una vez. Pégalo completo en la consola SQL de Neon.
BEGIN;

-- Periodos que crea la técnico (fechas y días efectivos de entrega).
CREATE TABLE IF NOT EXISTS periodos (
    id              UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    anio            SMALLINT     NOT NULL CHECK (anio BETWEEN 2020 AND 2100),
    nombre          VARCHAR(120) NOT NULL,
    fecha_inicio    DATE         NOT NULL,
    fecha_fin       DATE         NOT NULL,
    dias_efectivos  SMALLINT     NOT NULL CHECK (dias_efectivos > 0),
    activo          BOOLEAN      NOT NULL DEFAULT TRUE,
    creado_por      UUID         REFERENCES usuarios(id) ON DELETE SET NULL,
    creado_en       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    actualizado_en  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_periodo_fechas CHECK (fecha_fin >= fecha_inicio)
);
CREATE INDEX IF NOT EXISTS idx_periodos_anio ON periodos(anio);

-- Monto diario por estudiante según el nivel. Se cambia en Planificación > Montos por nivel.
-- Valores iniciales tomados de los documentos de menús de Digefoce (Decreto 12-2021):
-- preprimaria y primaria Q6.00; inicial, básico y diversificado Q4.00.
CREATE TABLE IF NOT EXISTS montos_nivel (
    nivel            VARCHAR(20)  PRIMARY KEY,
    monto_diario_q   NUMERIC(8,2) NOT NULL CHECK (monto_diario_q >= 0),
    actualizado_en   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
INSERT INTO montos_nivel (nivel, monto_diario_q) VALUES
    ('inicial', 4.00), ('preprimaria', 6.00), ('primaria', 6.00),
    ('basico', 4.00), ('diversificado', 4.00)
ON CONFLICT (nivel) DO NOTHING;

-- Escuelas: renglón y matrícula por nivel, por ejemplo {"preprimaria": 25, "primaria": 140}.
ALTER TABLE escuelas ADD COLUMN IF NOT EXISTS renglon VARCHAR(10);
ALTER TABLE escuelas ADD COLUMN IF NOT EXISTS matricula_niveles JSONB NOT NULL DEFAULT '{}'::jsonb;
CREATE INDEX IF NOT EXISTS idx_escuelas_renglon ON escuelas(renglon);

-- Menús: el PDF se guarda en la base (el disco de Render se borra en cada despliegue),
-- los niveles que cubre y la última lectura hecha con IA.
ALTER TABLE menus_oficiales ADD COLUMN IF NOT EXISTS documento_contenido BYTEA;
ALTER TABLE menus_oficiales ADD COLUMN IF NOT EXISTS niveles TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE menus_oficiales ADD COLUMN IF NOT EXISTS extraccion_ia JSONB;

-- Renglones del menú: la preparación a la que pertenecen y para cuántas porciones es la receta.
-- "Al gusto" (sal, especias) se guarda con cantidad 0.
ALTER TABLE menus_racion_items ADD COLUMN IF NOT EXISTS preparacion VARCHAR(150);
ALTER TABLE menus_racion_items ADD COLUMN IF NOT EXISTS porciones_receta SMALLINT;
ALTER TABLE menus_racion_items DROP CONSTRAINT IF EXISTS menus_racion_items_cantidad_check;
ALTER TABLE menus_racion_items ADD CONSTRAINT menus_racion_items_cantidad_check CHECK (cantidad >= 0);

-- Asignaciones: a qué periodo pertenecen y con qué datos se calculó el monto.
ALTER TABLE asignaciones_presupuesto ADD COLUMN IF NOT EXISTS periodo_id UUID REFERENCES periodos(id) ON DELETE RESTRICT;
ALTER TABLE asignaciones_presupuesto ADD COLUMN IF NOT EXISTS inscritos INT;
ALTER TABLE asignaciones_presupuesto ADD COLUMN IF NOT EXISTS dias_efectivos SMALLINT;
ALTER TABLE asignaciones_presupuesto DROP CONSTRAINT IF EXISTS chk_periodo_asig;
ALTER TABLE asignaciones_presupuesto ADD CONSTRAINT chk_periodo_asig CHECK (periodo_fin >= periodo_inicio);
CREATE INDEX IF NOT EXISTS idx_asig_periodo ON asignaciones_presupuesto(periodo_id);

-- Registro de cada uso de IA: qué se envió, qué respondió y qué decidió la persona.
CREATE TABLE IF NOT EXISTS ia_registros (
    id                UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    tipo              VARCHAR(40)  NOT NULL,
    modelo            VARCHAR(60)  NOT NULL,
    menu_id           UUID         REFERENCES menus_oficiales(id) ON DELETE SET NULL,
    documento_nombre  VARCHAR(255),
    documento_sha256  CHAR(64),
    documento_bytes   BIGINT,
    instrucciones_version VARCHAR(20) NOT NULL,
    respuesta         JSONB,
    error             TEXT,
    tokens_entrada    INT,
    tokens_salida     INT,
    decision          VARCHAR(20)  NOT NULL DEFAULT 'pendiente'
                      CHECK (decision IN ('pendiente','aceptada','editada','rechazada','error')),
    decidido_por      UUID         REFERENCES usuarios(id) ON DELETE SET NULL,
    decidido_en       TIMESTAMPTZ,
    creado_por        UUID         REFERENCES usuarios(id) ON DELETE SET NULL,
    creado_en         TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ia_registros_menu ON ia_registros(menu_id);

COMMIT;
