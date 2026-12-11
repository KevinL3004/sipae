-- Sprint 5: avisos y recordatorios. Se puede correr más de una vez.
BEGIN;

ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS avisos_correo BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS notificaciones (
  id                 UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  usuario_id         UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  escuela_id         UUID REFERENCES escuelas(id) ON DELETE CASCADE,
  tipo               VARCHAR(40)  NOT NULL,
  clave              VARCHAR(120) NOT NULL,
  titulo             VARCHAR(200) NOT NULL,
  mensaje            TEXT         NOT NULL,
  enlace             VARCHAR(120) NOT NULL,
  leida_en           TIMESTAMPTZ,
  resuelta_en        TIMESTAMPTZ,
  correo_enviado_en  TIMESTAMPTZ,
  creado_en          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_notificaciones_usuario_clave UNIQUE (usuario_id, clave)
);

CREATE INDEX IF NOT EXISTS idx_notificaciones_pendientes
  ON notificaciones (usuario_id, creado_en DESC) WHERE resuelta_en IS NULL;

COMMIT;
