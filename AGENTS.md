# SIPAE backend

Antes de tocar código lee `docs/CONTEXTO.md` (qué es SIPAE, reglas legales, roles, seguridad, normas KISS) y `docs/CAMBIOS.md` (qué cambió y qué falta).

- Cada cambio de comportamiento se anota en `docs/CAMBIOS.md`.
- Cambios de base de datos: archivo nuevo en `sql/migrations/`, que se pueda correr más de una vez.
- Nunca subas `.env`, llaves ni contraseñas: el repo es público.
- Antes de subir: `npm run lint && npm test && npm run build`.
- Un push a `master` despliega en Render.
