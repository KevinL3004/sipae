# SIPAE — Documento de contexto

> Léelo primero. Explica qué es SIPAE, cómo está armado, qué reglas legales respeta y qué normas sigue el código.
> Cualquier persona o agente (IA, CI, otro equipo) que trabaje en el repo debe poder arrancar solo con este archivo y `docs/CAMBIOS.md`.
> Estado: **v0.3 aprobada (2026-12-11)**. Sprint 0 en curso.
> v0.3 aplica las respuestas de Kevin (dos repos, renglón, periodos manuales, precios sugeridos, OPF sin subroles, todos los niveles).
> v0.2 incorporó la Ley de Alimentación Escolar, su reglamento, la circular DIGEPSA-DIGEFOCE-020-2026 y los menús oficiales 2025-2026.

---

## 1. Qué es

**SIPAE — Sistema Inteligente de Planificación Alimentaria Escolar.** Proyecto de graduación (UMG, Ingeniería en Sistemas) para el Programa de Alimentación Escolar en escuelas públicas de Guatemala.

Problema: la Organización de Padres de Familia (OPF) de cada escuela recibe un desembolso y un menú oficial, y tiene que planificar a mano qué comprar, cuándo, a quién y cómo rendir cuentas al final. SIPAE hace esa planificación casi sola, respeta las reglas de la ley y deja el cuadre listo para que la técnico lo mande a contabilidad.

Dominio: `sipae.sipaescolar.com` (frontend). API propuesta: `api.sipaescolar.com`. Correos desde `notificaciones@sipaescolar.com`.

## 2. Marco legal que el sistema respeta

Fuentes (todas de Guatemala), en `docs/fuentes/` cuando se suban al repo:

- Ley de Alimentación Escolar, Decreto 16-2017, reformada por Decreto 12-2021.
- Reglamento, Acuerdo Gubernativo 183-2018.
- Circular DIGEPSA-DIGEFOCE-020-2026 (16-mar-2026), lineamientos de compra para Nivel Inicial CECODII.
- Menús escolares oficiales: nacionales 2026 (preprimaria/primaria y nivel medio) y Totonicapán 2025.
- Guía de sensibilización a OPF de la Contraloría General de Cuentas: https://www.contraloria.gob.gt/wp-content/uploads/2021/11/OPF-Guia-de-Sensibilizacion_V16.pdf

Reglas que se convierten en validaciones del sistema:

| Regla | Fuente | Qué hace SIPAE |
|---|---|---|
| Monto diario por estudiante inscrito según el nivel (Q4 o Q6) | Ley art. 33 (reforma 12-2021) | Presupuesto = inscritos × monto del nivel × días efectivos del periodo. Monto configurable por nivel y año (ver §13). |
| Los fondos son solo para alimentos e insumos | Ley art. 36 | Las compras solo aceptan productos del catálogo de alimentos e insumos. |
| Compra local; mínimo 50 % a agricultura familiar (los menús 2026 piden 70 % del costo) | Ley art. 15; menús 2026 | Indicador de % de agricultura familiar en el plan y en el cuadre, con alerta si queda abajo. El umbral es configurable. |
| Proveedores del listado de agricultores acreditados por MAGA, priorizando la misma jurisdicción | Reglamento art. 20 y 21 | Catálogo de proveedores con marca "acreditado MAGA" y municipio. Se sugieren primero los de la zona. |
| La OPF elige a sus proveedores. Técnico, gestores, Dideduc y MAGA no intervienen | Circular 020-2026 | El técnico **no** elige ni cambia proveedores. Solo ve precios y calidad. |
| Cada compra con factura que cumpla con la SAT | Ley art. 16 | Una compra no se cierra sin factura (serie, número, NIT del proveedor, archivo). |
| Nunca pagos anticipados; se paga contra entrega y factura | Reglamento art. 20; circular | El sistema no permite registrar pago antes de la recepción. |
| Menú oficial por departamento y nivel, enviado en noviembre por DIGEFOCE | Reglamento art. 38 | El menú no lo inventa la OPF: se carga el oficial y el plan se arma con él. |
| Recetas para 40 raciones; factor = estudiantes ÷ 40 | Menús oficiales | Cálculo de cantidades por receta sin IA. |
| Sustituciones: mismo grupo y origen, máx. 2, sin cambiar agricultura familiar por procesados, mismo costo, con acta; el huevo no se sustituye | Menús oficiales | Sustitución validada por reglas y con aprobación del director (ver §6). |
| Recepción revisada por padres; no conformidades en el libro de actas | Circular 020-2026 | Registro de recepción con checklist y observaciones. |
| Publicar en lugar visible: opción de compra, productos, cantidades, precio unitario y total | Circular 020-2026 | Genera el cartel de compra listo para imprimir. |
| Rendición periódica en el mural de transparencia (PRA-FOR-34), firmado por presidente y tesorero | Guía Contraloría | Genera el mural con monto recibido, facturas por proveedor, estudiantes, periodo y saldo. La firma es física. |
| Planilla de beneficiarios PRA-FOR-210 solo se genera en el sistema SDR | Circular 020-2026 | SIPAE **no** la reemplaza; solo guarda el escaneo firmado como soporte. |
| El director responde por el 100 % de fondos mal usados | Ley art. 38 | Base de las aprobaciones del director (§6). |
| Denuncias: 1503 opción 2 | Circular 020-2026 | Se muestra en el pie del portal de la OPF. |

## 3. Flujo principal

1. **Periodo y carga (técnico).** Crea el periodo a mano (fechas y días efectivos, porque cambian cada año) y sube el documento oficial (menú por departamento y nivel).
2. **Lectura (IA).** La IA extrae del PDF, incluidas páginas que son imágenes: departamento, nivel, modalidad y las recetas con ingredientes, cantidades y presentación. La técnico revisa y corrige antes de guardar.
3. **Escuelas (sin IA).** El sistema filtra las escuelas por **renglón** (041, 042, 043…) y por departamento y nivel, y las propone. La técnico acepta, quita o agrega a mano. Al confirmar se crea una **asignación** por escuela (menú + periodo + presupuesto calculado).
4. **Plan automático (sin IA).** Para la OPF:
   - plan por día y semana (qué menú toca cada día),
   - insumos y cantidades (factor estudiantes ÷ 40 × receta − inventario),
   - calendario de compras (perecederos cerca del uso, el resto en la primera compra),
   - proveedores sugeridos (MAGA, misma zona),
   - precio de referencia por producto (ver §7). La OPF pone el precio final según sus cotizaciones,
   - presupuesto por semana e indicador de agricultura familiar.
   La OPF revisa, ajusta y confirma con un par de clics.
5. **Compra y recepción (OPF).** Registra cotizaciones, compras contra entrega, facturas y recepción. El inventario se mueve solo.
6. **Preparación (OPF).** Marca lo preparado por día.
7. **Recordatorios.** En el sistema y por correo: compras, recepciones, preparaciones, cierre del periodo.
8. **Cuadre.** Informe de lo asignado, gastado y ejecutado, sobrantes y faltantes, facturas, inventario e indicador de agricultura familiar. Genera el mural de transparencia. El director aprueba el cierre.
9. **Envío.** El cuadre y sus soportes van a la técnico (en el sistema y por correo con PDF y Excel). Ella lo manda a contabilidad (**fuera del sistema**).

## 4. Roles

| Rol | Quién | Puede |
|---|---|---|
| `admin` | Soporte del sistema | Personas, usuarios, catálogos, montos por año, configuración. No toca dinero. |
| `tecnico` | Técnico de alimentación (único usuario del Mineduc en el sistema) | Cargar documentos, decidir escuelas, crear asignaciones, verificar precios y calidad, recibir cuadres. **No elige proveedores.** |
| `director` | Director de la escuela | Ver todo de su escuela, aprobar acciones delicadas y el cierre del cuadre. |
| `docente` | Maestro encargado | Apoyo a la OPF; aprueba lo que el director le delegue. |
| `opf` | Padres de la OPF (un solo rol, sin cargos por ahora) | Planificar, cotizar, comprar, recibir, preparar, solicitar cambios. |

Reglas:
- Los permisos se validan **en el backend**. El frontend solo oculta botones.
- Cada usuario tiene un **ámbito** (escuela). El técnico ve las escuelas a su cargo.
- Nadie aprueba su propia solicitud.

## 5. Personas y usuarios

- `persona` (1) → (N) `usuario`. Un usuario pertenece a una sola persona.
- Persona = datos de la gente (nombres, apellidos, teléfono, correo de contacto).
- Usuario = credencial de acceso (correo de login, hash de contraseña, rol, escuela, activo).
- Ejemplo: la misma persona puede ser `opf` en la escuela A y `docente` en la escuela B, con dos usuarios.
- No se guardan DPI ni cuentas bancarias.

## 6. Acciones que necesitan aprobación

Se piden con una **solicitud de aprobación** (quién pide, qué cambia, antes/después, motivo). Aprueba el director, o el docente si el director lo delegó. Todo queda en la bitácora. La base es la responsabilidad legal del director (Ley art. 38).

| Acción | Aprueba |
|---|---|
| Anular una compra o factura ya registrada | Director (o docente delegado) |
| Editar monto, fecha o proveedor de una compra registrada | Director (o docente delegado) |
| Reembolso a un padre de familia | Director |
| Cambiar de proveedor en un plan confirmado | Director (o docente delegado) |
| Sustituir un alimento del menú (con acta) | Director |
| Ajuste de inventario por pérdida o merma | Director (o docente delegado) |
| Cambiar datos o desactivar a un miembro de la OPF | Director |
| Cerrar el cuadre y enviarlo a la técnico | Director |
| Cambiar menú o presupuesto de una asignación | Solo la técnico |

No necesitan aprobación: cotizar, registrar compra, subir factura, registrar recepción, marcar preparación, ajustar cantidades antes de confirmar, consultar.

Nada se borra físicamente: se anula y queda registrado.

## 7. Dónde va la IA y dónde no

**Con IA (solo aquí):**
1. Leer el documento cargado y extraer metadatos y recetas en un esquema fijo. Necesita visión porque varios PDF oficiales tienen las tablas como imagen.
2. Precio de referencia: en el sprint 3 quedó **sin IA**. La técnico guarda en el catálogo el precio de referencia de cada alimento (por su unidad de compra), con fuente, fecha y zona; la fuente citada es el boletín semanal de precios mayoristas de MAGA (precios.maga.gob.gt). Ese boletín solo cubre La Terminal, zona 4, Ciudad de Guatemala, y viene en unidades de mayoreo (quintal, caja, saco), así que el precio de la escuela es solo una guía: la OPF pone el de su cotización. Más adelante, opcional: que la IA lea el PDF de MAGA y proponga precios para revisar.
3. (Opcional, sprint final) Proponer un sustituto cuando falta un alimento, dentro de la lista oficial de intercambio. Las reglas de §2 lo validan después.

**Sin IA:** filtro de escuelas por renglón, plan por día y semana, cantidades, calendario de compras, presupuesto, proveedores sugeridos, inventario, alertas, notificaciones, cuadre, mural.

Reglas de la IA:
- Siempre sugiere; nunca decide. Una persona confirma.
- La salida se valida contra un esquema JSON antes de guardarla.
- Se guarda qué se envió, qué respondió y qué decidió la persona.
- El texto del documento es dato, nunca instrucción para el modelo.
- La clave del proveedor de IA vive solo en variables de entorno del backend.

Cómo está hecho (sprint 2):
- Modelo: Gemini de Google en su nivel gratuito (`IA_MODELO`, por defecto `gemini-3.8-flash`), llamado por REST sin librerías extra. Clave en `GEMINI_API_KEY`, solo en Render; se saca gratis en aistudio.google.com. Sin clave, el botón "Leer con IA" responde que no está configurado y todo lo demás funciona.
- Por qué gratis: las escuelas públicas no tienen presupuesto para pagar IA (decisión de Kevin, 2026-12-11).
- El PDF se manda completo (lee páginas escaneadas) y la respuesta sale en JSON con un esquema fijo (`src/ia/extraccion-menu.ts`). Máximo 20 MB por PDF.
- Si se acaba la cuota gratuita (error 429), el sistema lo dice y la técnico puede capturar a mano o intentar más tarde. La cuota exacta se ve en aistudio.google.com y cambia según Google.
- Llenado de formularios (`src/ia/formularios-ia.ts`): escuela, periodo, montos y alimento, desde PDF o foto. Cada formulario tiene botón "Llenar a mano". Solo documentos públicos: el nivel gratuito de Gemini pide no enviar datos personales, así que Personas, Usuarios, Proveedores y Facturas se llenan a mano.
- Compras (sprint 4): acceso por escuela con `asegurarAccesoEscuela` (`src/escuelas/acceso-escuela.ts`), también en inventario. La OPF registra y recibe; la técnico o la directora verifican, nunca quien registró. Verificar mete lo comprado al inventario (`src/compras/reglas-compra.ts`).
- Facturas FEL (`src/compras/factura-fel.ts`): la compra se llena desde el XML de la factura electrónica de la SAT, leído en el servidor sin IA (`POST /compras/factura-fel/:escuelaId`). En FESP se descarta el CUI del vendedor.
- En el nivel gratuito Google puede usar lo enviado para mejorar sus productos. Por eso solo se envían los PDF oficiales de menús, que son públicos y no tienen datos personales. Nunca enviar documentos con datos de estudiantes o personas.
- Cada lectura queda en `ia_registros`: huella SHA-256 del PDF, versión de instrucciones, respuesta, tokens y la decisión de la técnico (aceptada, editada o rechazada).
- Costo: Q0 mientras se use el nivel gratuito.

## 8. Arquitectura

Dos repos (decisión de Kevin: un cambio en uno no afecta al otro; Render y Cloudflare ya están configurados):

| Repo | Contenido | Despliegue |
|---|---|---|
| `KevinL3004/sipae` | Backend NestJS + TypeORM + PostgreSQL (Neon) y `docs/` | Render |
| `KevinL3004/angular` | Frontend Angular 21 | Cloudflare Pages |

El código CodeIgniter viejo de `sipae` queda en la etiqueta `legacy-ci4`. Este documento vive en `sipae/docs/` y el frontend lo enlaza desde su README.

- Correo: Brevo (API transaccional) desde el backend.
- Recordatorios: cron externo (GitHub Actions, `.github/workflows/avisos.yml`, 7:00 de Guatemala) que llama a `POST /api/v1/notificaciones/generar` con el encabezado `x-cron-secret`, porque el plan gratis de Render se duerme. Manda un correo diario por persona con sus avisos nuevos; cada quien lo puede apagar. Las preparaciones todavía no tienen recordatorio porque no existe la pantalla para marcarlas.
- Archivos: el disco de Render se borra en cada despliegue. Los PDF de menús se guardan en la base (columna `documento_contenido`, máximo 20 MB). Las facturas de compra también se guardan en la base (`factura_contenido`, máximo 8 MB) desde el sprint 4. Las actas siguen pendientes.

Módulos del backend:
`auth`, `personas`, `usuarios`, `escuelas`, `periodos`, `documentos`, `ia`, `menus`, `asignaciones`, `planes`, `proveedores`, `precios`, `compras`, `inventario`, `aprobaciones`, `notificaciones`, `cuadres`, `bitacora`.

## 9. Seguridad (mínimo obligatorio)

- Contraseñas con argon2 o bcrypt.
- Un solo token de 15 minutos. El frontend lo renueva con `POST /auth/renovar` mientras hay uso y cierra la sesión tras 15 minutos sin uso. Cambiar la contraseña impide renovar.
- Sin registro público: usuarios por invitación (correo con enlace de un solo uso).
- Recuperación de contraseña por correo con token de un solo uso y expiración.
- `helmet`, CORS solo al dominio, límite de intentos en login, `ValidationPipe` con `whitelist` y `forbidNonWhitelisted`.
- Guard de rol + guard de ámbito en cada endpoint.
- Migraciones; `synchronize: false` en producción.
- Archivos: validar tipo y tamaño; descargar con URL firmada.
- Secretos solo en variables de entorno; `.env.example` sin valores reales. El repo es público.
- Bitácora de acciones sensibles.
- Errores monitoreados (Sentry).
- Límite de intentos: 120 solicitudes/min por IP en general y 5/min en login, recuperar y cambiar contraseña.
- La API arranca solo si están todas las variables obligatorias (`src/config/env.ts`).

## 10. Normas KISS del código

- Un módulo = una responsabilidad. Sin capas que no se usan.
- Tipos explícitos; nada de `any`.
- Una sola forma de respuesta: `{ status, respuesta, mensaje, data }`.
- Reglas de negocio y legales en funciones puras con prueba unitaria.
- Montos y umbrales legales en configuración, no en el código.
- Nombres en español para el dominio.
- Cada cambio de comportamiento se anota en `docs/CAMBIOS.md`.
- Frontend responsivo: cada pantalla se usa desde un celular (ancho 360 px) sin scroll horizontal; las tablas se desplazan dentro de su tarjeta, sin mover la página; el menú lateral se abre con un botón.

## 11. Cómo correrlo

Backend (repo `sipae`, rama `master`):

```bash
cp .env.example .env          # llena los valores
docker compose up -d postgres # Postgres local en el puerto 5433
npm ci
npm run start:dev             # http://localhost:3000/api/v1
npm test && npm run lint      # lo mismo que corre CI
```

Base de datos: el esquema inicial está en `sql/sipae_postgres.sql`. Los cambios van como archivos nuevos en `sql/migrations/AAAAMMDD_descripcion.sql`, escritos para poder correrse más de una vez (`IF NOT EXISTS`). En Neon se pegan en la consola SQL.

Frontend (repo `angular`, rama `main`): `npm ci && npm start` → http://localhost:4200.

Despliegue: un push a `master` (sipae) despliega en Render; un push a `main` (angular) despliega en Cloudflare Pages.

Variables de entorno del backend: ver `.env.example`. En Render deben existir todas las obligatorias, además de `FRONTEND_URL`, `BREVO_API_KEY`, `MAIL_FROM` y `CRON_SECRET` (el mismo valor va en el secreto `CRON_SECRET` del repo en GitHub). Para leer menús con IA, `GEMINI_API_KEY` (opcional).

## 12. Glosario

- **OPF:** Organización de Padres de Familia.
- **Renglón:** clasificación de la escuela (041, 042, 043…) que decide a qué escuelas aplica un menú.
- **Periodo:** fechas y días efectivos de un desembolso; lo crea la técnico.
- **DIGEFOCE / DIGEPSA:** direcciones del Mineduc que emiten menús y lineamientos.
- **MAGA:** Ministerio de Agricultura; acredita a los agricultores familiares proveedores.
- **SDR:** sistema del Mineduc donde se genera la planilla PRA-FOR-210.
- **Desembolso:** transferencia a la OPF para un periodo.
- **Asignación:** menú + periodo + presupuesto que la técnico da a una escuela.
- **Plan:** lo que la OPF va a preparar y comprar, por día y semana.
- **Cuadre:** presupuesto vs ejecutado con soportes y mural de transparencia.

## 13. Por confirmar (no bloquea)

- **Montos por nivel.** Valores iniciales según el Decreto 12-2021, que viene citado en los menús oficiales 2026: preprimaria y primaria Q6, inicial y media (básico y diversificado) Q4. Kevin recordaba Q4 para preprimaria. La técnico los cambia en la pantalla de montos (`PATCH /montos-nivel/:nivel`).
- **Renglón.** Si el PDF del menú dice a qué renglón aplica, la IA lo lee; si no, la técnico lo escoge al crear la asignación.
- **Precios de referencia.** Decidido en el sprint 3: precio por alimento en el catálogo, citando a MAGA (mayoreo, zona 4 capital). No se revisó el INE.
- **Días de cada menú.** El plan rota M1, M2… en orden y la OPF cambia el menú de cada día. Falta confirmar si el documento oficial asigna menús a días fijos.
