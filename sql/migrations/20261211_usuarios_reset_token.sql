-- Columnas que usa la recuperación de contraseña y que faltaban en sipae_postgres.sql.
-- Seguro de correr varias veces.
BEGIN;
ALTER TABLE usuarios
    ADD COLUMN IF NOT EXISTS reset_token_hash   TEXT,
    ADD COLUMN IF NOT EXISTS reset_token_expira TIMESTAMPTZ;
COMMIT;
