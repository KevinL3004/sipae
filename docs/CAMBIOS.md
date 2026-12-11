# SIPAE — Registro de cambios

Un bloque por sprint o cambio importante. Lo más nuevo arriba.
Cada entrada dice **qué cambió, por qué y qué hay que hacer** (migraciones, variables de entorno, pasos manuales).

---

## Sprint 1 — Personas y usuarios (en producción desde 2026-12-11)

### Qué cambió
- Nueva tabla `personas` (nombres, apellidos, teléfono, correo de contacto). Sin DPI ni cuentas bancarias.
- Una persona puede tener varios usuarios; cada usuario pertenece a una sola persona (`usuarios.persona_id`, obligatorio).
- Se quitó `usuarios.nombre_completo`. La API sigue devolviendo `nombreCompleto`, calculado a partir de la persona.
- Nuevo módulo `/personas` (técnico y director): listar con búsqueda `?q=`, ver con sus usuarios, crear y editar. Un director no puede editar a una persona que tiene usuario técnico.
- `POST /users` pide `personaId` (persona existente) **o** `persona` (datos de una nueva), nunca ambos. El correo de usuario no se puede repetir.
- `GET /users?personaId=` lista los usuarios de una persona.
- Se borró `sql/init.sql/sipae_postgres (1).sql`, una copia vieja que no se usaba.

### Qué hay que hacer antes de desplegar
1. ✅ Correr `sql/migrations/20261211_personas.sql` en la consola SQL de Neon (hecho el 2026-12-11). Crea una persona por cada usuario existente con su nombre actual; se puede correr dos veces sin daño.
2. Desplegar backend y frontend juntos, porque el formulario de usuarios cambia.

## Sprint 0 — Base del rediseño (en producción desde 2026-12-11)

### Qué cambió
- Correo transaccional con Brevo (`src/correo`). Sin `BREVO_API_KEY` y `MAIL_FROM` no se envía nada y queda un aviso en el log.
- Recuperar contraseña manda un enlace por correo, válido 30 minutos y de un solo uso. El token va en el fragmento (`#u=…&t=…`) para que no quede en logs. Al cambiar la contraseña se cierran las sesiones abiertas.
- `helmet`, CORS limitado a `FRONTEND_URL`, `trust proxy` para Render.
- Límite de intentos: 120/min por IP en general, 5/min en login, recuperar y cambiar contraseña.
- La API no arranca si falta una variable obligatoria o si los secretos JWT miden menos de 32 caracteres o son iguales.
- `docker-compose.yml` lee las contraseñas de `.env` (ya no van escritas en el repo). Nuevo `.env.example`.
- CI en GitHub Actions: lint, pruebas y build en cada push.
- Documentos `docs/CONTEXTO.md` y `docs/CAMBIOS.md`.
- Frontend (repo `angular`, rama `rediseno`): diseño responsivo (menú lateral que se abre con un botón en pantallas de 900 px o menos, formularios en una columna, tablas que se desplazan dentro de su tarjeta) y la pantalla de nueva contraseña lee el enlace del correo.

### Qué hay que hacer antes de desplegar
1. En Render, revisar que `JWT_SECRET` y `JWT_REFRESH_SECRET` sean distintos y tengan 32 caracteres o más. Si no, generar nuevos con
   `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` (cerrará las sesiones abiertas).
2. En Render, agregar `FRONTEND_URL=https://sipae.sipaescolar.com` (más orígenes separados por coma si hace falta).
3. En Render, agregar `BREVO_API_KEY`, `MAIL_FROM` y `MAIL_FROM_NAME`. El remitente debe estar verificado en Brevo.
4. Desplegar backend y frontend juntos: el frontend nuevo ya no espera el token en la respuesta.
5. Pendiente: autenticar `sipaescolar.com` en Brevo (Remitentes, dominios e IP → Dominios) y agregar el remitente `notificaciones@sipaescolar.com`. Hasta entonces Brevo rechaza los correos.

## 2026-12-11 — Arreglo de seguridad (en master)

- Se quitó `POST /auth/register`: cualquiera podía crearse un usuario técnico.
- `forgot-password` ya no devuelve el token de recuperación.
- Los hashes de contraseña y de tokens ya no salen en ninguna respuesta (`select: false`).
- Un director ya no puede crear técnicos, asignar ese rol ni modificar a un técnico.
- Login y refresh rechazan usuarios inactivos.
- Migración `sql/migrations/20261211_usuarios_reset_token.sql` (columnas de recuperación que faltaban en el esquema).

**Acción:** cambiar las contraseñas de las cuentas reales, porque el token de recuperación estuvo expuesto.

## Decisiones del rediseño (2026-12-11)

- Dos repos: `sipae` (backend y docs, Render) y `angular` (frontend, Cloudflare Pages).
- El menú es oficial por departamento y nivel (DIGEFOCE). La IA solo extrae metadatos y recetas del PDF.
- Las escuelas se filtran sin IA por renglón (041, 042, 043…), departamento y nivel. La técnico crea los periodos a mano.
- La técnico no elige proveedores (circular 020-2026). Precio de referencia sugerido (MAGA/INE); la OPF pone el precio final.
- Presupuesto = inscritos × monto del nivel × días efectivos. Montos configurables.
- Validaciones legales: factura SAT obligatoria, sin pago anticipado, % de agricultura familiar, sustituciones con reglas.
- Roles: `tecnico`, `director`, `docente`, `opf` (un solo rol, sin cargos) y `admin`. Todos los niveles desde el inicio.
- Frontend responsivo.
