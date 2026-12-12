# SIPAE — Registro de cambios

Un bloque por sprint o cambio importante. Lo más nuevo arriba.
Cada entrada dice **qué cambió, por qué y qué hay que hacer** (migraciones, variables de entorno, pasos manuales).

---

## Sprint 6: cuadre del periodo y mural de transparencia (12 de diciembre de 2026)

### Qué cambió
- **Módulo `cuadres`** (reemplaza a `liquidaciones`; la tabla sigue llamándose `liquidaciones`). Un cuadre por asignación. Sin IA.
- **Cálculo** (`src/cuadres/cuadre-calculo.ts`, función pura con pruebas):
  - Asignado, planificado, gastado (solo compras verificadas), por verificar, rechazado, saldo y % de ejecución.
  - Facturas del periodo y total por proveedor.
  - Alimentos: lo planificado contra lo comprado, con estado completo, faltó comprar, de más, fuera del plan o unidad distinta.
  - Inventario que sobra en bodega e indicador de agricultura familiar contra el mínimo del periodo.
  - Avisos (periodo sin terminar, facturas sin número o sin archivo, agricultura familiar baja, faltantes) y bloqueos: **no se puede cerrar con compras por verificar**.
- **Flujo.**
  - La OPF genera el cuadre (`POST /cuadres/generar`). Mientras está abierto se calcula con los datos del momento.
  - El director lo cierra y lo manda (`PATCH /cuadres/:id/cerrar`): se congela el detalle, el periodo queda **cerrado** y ya no se registran compras. Avisa a la técnico y al director en el sistema y le manda a la técnico un correo con el PDF, el Excel y el mural.
  - La técnico lo aprueba (`PATCH /cuadres/:id/aprobar`, el periodo queda **auditado**) o lo devuelve con observaciones (`PATCH /cuadres/:id/observar`, el periodo se abre otra vez para corregir). La OPF recibe el aviso.
  - Cada paso queda en el historial del cuadre (quién, cuándo y observaciones). Nada se borra.
- **Archivos** (`GET /cuadres/:id/archivo/pdf | excel | mural`): PDF del cuadre, Excel con 5 hojas (resumen, facturas, por proveedor, alimentos, inventario) y el mural de transparencia en PDF horizontal con monto recibido, facturas por proveedor, estudiantes, periodo, saldo y líneas para la firma física del presidente y el tesorero.
- Librerías nuevas: `pdfkit` y `fflate` (el Excel se arma sin `exceljs`, que traía dependencias con vulnerabilidades). `npm audit --omit=dev` queda en 0.
- El correo ahora acepta adjuntos.

### Qué hay que hacer
1. Correr `sql/migrations/20261216_sprint6_cuadre.sql` en Neon **antes** de pasar el backend a producción (agrega `detalle`, `historial`, `cerrado_por`, `revisado_por` y `revisado_en` a `liquidaciones`, y hace que el trigger no toque cuadres cerrados; se puede correr más de una vez).

---

## Sprint 5: avisos y recordatorios (11 de diciembre de 2026)

### Qué cambió
- **Avisos en el sistema.** Tabla nueva `notificaciones` (un aviso por persona y por `clave`, sin repetirse). La campana del encabezado muestra cuántos hay sin leer y la página `/notificaciones` los lista, con "marcar como leído" y "marcar todos".
- **Recordatorios que se calculan solos** (`src/notificaciones/avisos.ts`, funciones puras con pruebas):
  - **Compra próxima:** lo que el plan confirmado dice comprar hoy, mañana o pasado mañana (2 días antes). Va a la OPF.
  - **Recepción pendiente:** compra registrada sin recepción. Va a la OPF.
  - **Compra por verificar:** compra con factura y recepción. Va a la directora y a la técnico, menos a quien la registró.
  - **Plan sin confirmar:** el periodo empieza en 7 días o menos y la OPF no ha confirmado el plan.
  - **Cierre del periodo:** faltan 5 días o menos para que termine. Va a la OPF.
  - Cuando el motivo desaparece (se registró la recepción, se verificó, se confirmó el plan) el aviso se marca como resuelto y deja de verse. Si vuelve a aplicar, se abre otra vez.
  - Se recalculan al abrir los avisos (como máximo una vez por minuto por persona) y cada mañana con la tarea programada.
- **Avisos de una sola vez:** a quien registró la compra le llega "Compra verificada" o "Compra rechazada" con el motivo.
- El supervisor no recibe recordatorios (solo consulta).
- **Correo diario.** `POST /api/v1/notificaciones/generar` recalcula todo y manda **un solo correo por persona** con lo nuevo desde el último correo. Se protege con el encabezado `x-cron-secret` (comparación en tiempo constante; sin `CRON_SECRET` responde 503, con clave mala 401; máximo 5 llamadas por minuto). Cada persona puede apagar el correo en la página de avisos (`PATCH /notificaciones/preferencias`, columna `usuarios.avisos_correo`). Sin `BREVO_API_KEY` no se manda nada.
- Limpieza: se borran los avisos resueltos hace más de 30 días y los avisos leídos de una sola vez con más de 60 días.
- **Tarea programada** `.github/workflows/avisos.yml`: todos los días a las 7:00 de Guatemala (13:00 UTC) llama al endpoint, con reintentos porque Render gratis tarda en despertar. También se puede correr a mano desde la pestaña Actions.

### Qué hay que hacer
1. Correr `sql/migrations/20261215_sprint5_avisos.sql` en Neon **antes** de pasar el backend a producción (agrega `usuarios.avisos_correo` y la tabla `notificaciones`; se puede correr más de una vez).
2. Generar una clave larga (`openssl rand -hex 32`) y ponerla igual en dos lugares: `CRON_SECRET` en Render y el secreto `CRON_SECRET` del repo `sipae` en GitHub.
3. GitHub solo corre tareas programadas desde la rama por defecto del repo. La de `sipae` es `main` (el prototipo viejo), así que hay que cambiarla a `master`.

---

## Sprint 4: compras por escuela, factura en la base, recepción y verificación (11 de diciembre de 2026)

### Qué cambió
- **Acceso por escuela.** Todos los endpoints de `/compras` y `/inventario` revisan que la persona esté asignada a la escuela (la técnico ve todas). Para los que reciben un id de compra o proveedor, la escuela se toma de esa compra o proveedor. Las pantallas de compras, proveedores, inventario y liquidaciones listan solo las escuelas de la persona (`GET /planes/escuelas`).
- **Quién hace qué.**
  - La OPF (directora, docente encargado, secretaria) registra compras, lee la factura FEL, adjunta la factura, registra la recepción y administra proveedores. La técnico ya no crea proveedores ni lee facturas: solo consulta.
  - La técnico y la directora verifican o rechazan, pero **nadie revisa la compra que registró**.
  - El supervisor solo consulta compras e inventario de las escuelas a las que está asignado.
  - Si el rol no puede hacer algo, el mensaje ahora dice "Tu rol no puede hacer esta acción".
- **Se quitaron** `POST /compras/planes`, `PATCH /compras/planes/:id/aprobar`, `GET /compras/planes/detalle/:id` y `POST /compras/asignaciones`. Permitían crear y aprobar planes saltándose el plan automático; los planes se confirman en `/planes` y las asignaciones se crean en Planificación. `GET /compras/planes/:escuelaId` devuelve solo planes confirmados.
- **Registrar compra** (`POST /compras/realizadas`):
  - Pide un plan confirmado, fecha que no sea futura, alimentos del catálogo sin repetir, precio mayor que cero y un proveedor de la misma escuela.
  - El total lo calcula el servidor con los renglones (lo que mande el navegador se ignora).
  - No deja que lo registrado (sin contar lo rechazado) pase del monto asignado.
  - Guarda la autorización FEL en su propio campo (`autorizacion_fel`) en vez de en observaciones.
- **Factura en la base.** `POST /compras/realizadas/:id/factura` guarda el archivo en `factura_contenido` (hasta 8 MB) y revisa los primeros bytes para aceptar solo PDF, JPEG, PNG o WebP. Las facturas viejas que estaban en el disco de Render ya no existen: la descarga dice "vuelve a adjuntarla".
- **Recepción.** `PATCH /compras/realizadas/:id/recepcion` con `{ conforme, observaciones }`. Si no llegó bien, las observaciones son obligatorias.
- **Verificar** (`PATCH …/verificar`) pide archivo de factura, número de factura, proveedor con NIT, recepción conforme y que el total cuadre. Al verificar, lo comprado **entra al inventario** de la escuela (convierte quintales, arrobas, kilos y onzas a libras). Si la unidad no se puede convertir (por ejemplo litros contra libras), avisa qué sumar a mano.
- **Rechazar** (`PATCH …/rechazar`) pide `{ motivo }`, que la OPF ve en la lista. Se guarda quién revisó y cuándo.
- **Resumen** (`GET /compras/resumen/:escuelaId`) usa la asignación abierta del periodo actual y separa lo verificado de lo que está por revisar.
- Los movimientos de inventario ya no devuelven los datos de la persona que los registró, solo su nombre.
- Frontend: resumen del monto arriba de la lista, botón **Registrar recepción**, Verificar dice qué falta, Rechazar pide el motivo y el detalle muestra recepción y revisión.

### Qué hay que hacer
Correr `sql/migrations/20261214_sprint4.sql` en Neon **antes** de pasar el backend a producción. Agrega columnas y no borra nada; se puede correr más de una vez.

---

## Lectura de facturas FEL sin IA (11 de diciembre de 2026)

### Qué cambió
- `POST /compras/factura-fel/:escuelaId` recibe el archivo XML de una factura electrónica (FEL) de la SAT en el campo `xml` (hasta 2 MB). Lo pueden usar la técnico, la directora y la OPF; quien no es técnico necesita estar asignado a la escuela.
- El XML se lee en el servidor de SIPAE con `fast-xml-parser`, **sin IA**, así que los datos de la factura no salen a ningún servicio externo. No guarda nada: devuelve una propuesta y la persona revisa y guarda la compra como antes.
- Devuelve número (serie-número), autorización, fecha, total, proveedor (busca entre los proveedores activos de la escuela por NIT y luego por nombre), artículos con cantidad, unidad y precio, y `faltan` (proveedor, alimentos sin pareja y siempre el plan de compra).
  - El precio unitario sale de Total ÷ Cantidad, para que los descuentos queden incluidos.
  - Los alimentos se emparejan con el catálogo solo cuando el nombre coincide sin dudas; si no, la persona lo elige.
  - En la factura especial (FESP) el vendedor es el receptor y su DPI (CUI) no se devuelve ni se guarda.
  - Rechaza archivos con DOCTYPE o ENTITY y facturas que no estén en quetzales.
- Frontend: en **Registrar compra** hay un botón **Leer factura FEL (XML)**; lo demás se puede seguir llenando a mano. Elegir el plan después no borra los artículos de la factura.

### Qué hay que hacer
Nada. No hay migración ni variables nuevas.

---

## Sesión, colores y llenado de formularios con IA (11 de diciembre de 2026)

### Qué cambió
- **Sesión**: un solo token que dura 15 minutos (fijo en el código, ya no lee `JWT_EXPIRES_IN`). Se quitó el refresh token y los endpoints `/auth/refresh` y `/auth/logout`.
  - Mientras la persona usa el sistema, el frontend pide `POST /auth/renovar` cuando el token tiene más de 5 minutos. Si pasan 15 minutos sin uso, cierra la sesión y lleva al login con el aviso "pasaron 15 minutos sin uso". Todas las pestañas comparten la última actividad.
  - El token lleva una huella de la contraseña: si la contraseña cambia, ya no se puede renovar.
  - Antes la sesión se cerraba a los 2 minutos, probablemente por `JWT_EXPIRES_IN` en Render.
- **Llenar con IA**: `GET /ia/formularios` dice qué formularios puede llenar cada rol; `POST /ia/formularios/:clave` recibe un PDF o una foto (JPG, PNG, WEBP; hasta 20 MB) y devuelve `{ campos, faltan }`. No guarda el documento ni el formulario; cada lectura queda en `ia_registros` (tipo `formulario_<clave>`).
  - Formularios: escuela (incluye matrícula por nivel), periodo, montos por nivel y alimento. Todos de la técnico.
  - Cada valor se revisa (tipo, rango, fecha real, opciones válidas); lo que falta o viene mal se pide a la persona.
  - Personas, Usuarios, Proveedores y Facturas no se envían a la IA: los términos del nivel gratuito de Gemini dicen "Do not submit sensitive, confidential, or personal information to the Unpaid Services".
- Frontend: caja "Sube un documento y lleno lo que encuentre" con los botones **Subir documento** y **Llenar a mano** al inicio de esos formularios. Modo claro, oscuro y sistema (botón en la barra superior) y colores con variables para que todo texto se lea.

### Qué hay que hacer
1. En Render (backend), borrar `JWT_EXPIRES_IN`, `JWT_REFRESH_SECRET` y `JWT_REFRESH_EXPIRES_IN`; ya no se usan. `JWT_SECRET` sigue igual.
2. Opcional, en Neon, la columna que ya no se usa: `ALTER TABLE usuarios DROP COLUMN IF EXISTS refresh_token_hash;`
3. `GEMINI_API_KEY` en Render activa el llenado con IA; sin ella las cajas no aparecen y todo se llena a mano.

---

## Sprint 3 — Plan automático de la OPF (rama `rediseno`)

### Qué cambió
- Nuevo módulo `planes` (`src/planes/`), sin IA. `plan-automatico.ts` tiene el cálculo en funciones puras con pruebas:
  - Días: solo lunes a viernes dentro del periodo, hasta los días efectivos. Los menús rotan M1, M2… en orden.
  - Cantidades: receta ÷ raciones de la receta (40) × estudiantes de la escuela. Onzas, gramos y kilos pasan a libras; ml a litros. Libras y litros se redondean hacia arriba a centésimas; unidades y paquetes a enteros.
  - Calendario: lo perecedero (vida útil de 7 días o menos, o marcado perecedero) se compra por semana, el primer día que se usa. Lo no perecedero, una sola vez al inicio. Si el catálogo no lo dice, se programa por semana con una nota.
  - Inventario de la escuela: se descuenta de las primeras compras.
  - Presupuesto por semana en proporción a sus días, e indicador de agricultura familiar (mínimo del periodo: 50 % por defecto según la Ley, art. 15; los menús 2026 piden 70 %, y la técnico lo cambia en el periodo).
  - Proveedores sugeridos: hasta 3 de la escuela que venden ese alimento; primero los acreditados por MAGA y del mismo municipio.
- Endpoints (`/planes`): `GET ?escuelaId`, `GET :id` (técnico y OPF de la escuela), `POST generar`, `PATCH :id/dias`, `PATCH :id/items/:itemId`, `PATCH :id/confirmar` (solo OPF de la escuela).
  - Confirmar pide precio en todo y costo ≤ monto asignado. Un plan confirmado ya no se edita.
- Catálogo: `PATCH /menus/alimentos/:id` (técnico) para precio de referencia, fuente, fecha, zona, unidad de compra, perecedero, vida útil y origen (agricultura familiar o procesado). Al guardar recetas, los alimentos que no están en el catálogo se crean solos y quedan enlazados.
- Proveedores: `acreditadoMaga` y `municipio`. Periodos: `minimoAgriculturaFamiliar` (0 a 100).
- Conciliación de compras: suma lo planeado por alimento, porque ahora un perecedero aparece una vez por semana.
- Nueva tabla `plan_dias`; `items_plan_compra` gana proveedor y origen.
- `GET /planes/escuelas`: escuelas que ve cada uno (la técnico todas, la OPF las suyas). `GET /planes?escuelaId` devuelve también los grupos de raciones de cada asignación.
- Volver a generar un borrador conserva los precios y proveedores que la OPF ya había puesto.
- Frontend (repo `angular`, rama `rediseno`):
  - **Compras** abre la nueva página del plan: asignaciones de la escuela, generar o volver a generar, resumen (costo contra monto, agricultura familiar, días), pestañas Compras, Menú por día y Por semana, y confirmar. La OPF edita fecha, cantidad, precio y proveedor; la técnico solo mira. En teléfono las tablas se ven como tarjetas y se puede imprimir.
  - **Alimentos**: la técnico edita precio de referencia, unidad, fuente, fecha, zona, perecedero, vida útil y origen, con una ayuda para pasar el precio de MAGA (quintal, arroba, ciento, docena) a la unidad de compra. Avisa cuántos alimentos no tienen precio.
  - **Proveedores**: municipio y "acreditado por MAGA" al crearlos, con insignia en la lista.
  - **Planificación > Periodos**: mínimo de agricultura familiar.
  - El docente encargado ya ve Compras.

### Qué hay que hacer antes de desplegar
1. Correr `sql/migrations/20261213_sprint3.sql` en la consola SQL de Neon. Se puede correr dos veces y no borra datos.
2. En el catálogo, la técnico pone precio y si es perecedero a cada alimento. Sin precio, el plan se genera igual y la OPF pone el de su cotización.
3. Desplegar backend y frontend juntos.

## Sprint 2 — Documentos, lectura con IA, periodos y escuelas sugeridas (rama `rediseno`)

### Qué cambió
- El PDF del menú se guarda en la base (`menus_oficiales.documento_contenido`), no en el disco de Render, que se borra en cada despliegue. Solo se aceptan PDF reales, de hasta 20 MB.
- `POST /menus/:id/extraer` (técnico, 10 por hora): la IA (Gemini, nivel gratuito) lee el PDF y propone departamento, niveles y recetas en un esquema fijo. No guarda nada en el menú: devuelve la propuesta y los renglones listos para revisar.
- `POST /menus/:id/opciones-racion` acepta `iaRegistroId` e `iaDecision` (`aceptada` o `editada`) para dejar constancia de lo que hizo la técnico. `PATCH /menus/:id/extraccion/:registroId` la marca como rechazada.
- Los renglones del menú guardan la preparación y para cuántas raciones es la receta (los oficiales son para 40). La sugerencia de compra divide entre esas raciones.
- `PATCH /menus/:id` edita nombre, fechas, departamento y niveles de un menú en borrador.
- Nueva tabla `ia_registros` con cada lectura: huella del PDF, respuesta, tokens y decisión.
- La IA es Gemini en su nivel gratuito (decisión de Kevin: las escuelas públicas no pueden pagarla). Primero se hizo con Claude; se cambió antes de pasar a producción.
- Periodos: `GET/POST /periodos`, `PATCH /periodos/:id`. La técnico los crea con fechas y días efectivos.
- Montos por nivel: `GET /montos-nivel`, `PATCH /montos-nivel/:nivel`. Valores iniciales del Decreto 12-2021: preprimaria y primaria Q6; inicial, básico y diversificado Q4.
- Escuelas: `renglon` (3 dígitos) y `matriculaNiveles` (inscritos por nivel). La matrícula total se calcula sola cuando llega la matrícula por nivel.
- `GET /asignaciones/sugerencia?menuId&periodoId&renglones=041,042`: escuelas del departamento del menú con ese renglón, inscritos en los niveles del menú y monto = inscritos × monto del nivel × días efectivos. Las escuelas sin renglón o sin matrícula por nivel salen aparte para completarlas.
- `POST /asignaciones/confirmar`: crea las asignaciones de las escuelas que la técnico dejó marcadas. Si una ya estaba asignada en ese periodo, la salta y lo dice.
- Frontend (repo `angular`, rama `rediseno`):
  - Nueva página **Planificación** (solo técnico) con tres pestañas: asignar escuelas (menú + periodo + renglones, casillas, total y confirmación), periodos y montos por nivel.
  - En **Menú oficial**, el botón "Recetas" abre los datos del menú (departamento y niveles), el botón "Leer el PDF con IA" y una tabla editable con preparación y raciones de la receta. Guardar registra si la técnico aceptó o editó la lectura; cerrar sin guardar la marca como rechazada.
  - Se quitó "Distribuir": lo reemplaza Planificación, que calcula el monto.
  - **Escuelas**: renglón e inscritos por nivel; la matrícula total se calcula sola.

### Qué hay que hacer antes de desplegar
1. Correr `sql/migrations/20261212_sprint2.sql` en la consola SQL de Neon. Se puede correr dos veces sin daño y no borra datos.
2. En Render, agregar `GEMINI_API_KEY` (gratis, de aistudio.google.com, sin tarjeta). Sin ella todo funciona menos "Leer con IA". Opcional: `IA_MODELO`.
3. Los menús que ya tenían PDF en el disco de Render hay que volver a subirlos; el sistema avisa al intentar descargarlos.
4. Desplegar backend y frontend juntos.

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
