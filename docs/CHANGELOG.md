# Coope Docs — Registro de cambios

Formato inspirado en *Keep a Changelog*. Este registro solo incluye cambios reales del repositorio. No hay versiones publicadas ni releases. El estado operativo está en [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md).

## [Sin publicar] — 2026-12-26 — Etapa 8: diseñador visual y wiki

Se implementaron localmente RF-026 y RF-027 reutilizando el registro de componentes, colecciones, proyección Yjs y permisos existentes.

### Añadido

- Registro de componentes con `COMPONENTS` y catálogo `/api/v1/templates/` ampliado con `componentSpecs`, `defaultDesign` y la plantilla `wiki` (`character-sheet`, `relation-list`, `article-index`).
- Validación de configuración de colección contra el registro (componentes, claves de ajustes, tipos, rangos, orden y obligatorios) en creación, `PATCH` y `PUT /design/`; endpoint Owner-only `POST /design/reset/` para restaurar valores por defecto con control de `config_revision` (`409 Conflict`).
- Diseñador visual en frontend: activar/desactivar, reordenar (botones y flechas ↑/↓ con teclado), configurar tema/layout/ajustes, vista previa antes de publicar, restauración de defaults y recarga ante conflicto de revisión. Arrastrar y soltar libre queda `[FUTURO]`.
- Atributos tipados (`text`, `number`, `boolean`, `date`) y relaciones entre fichas de la misma colección en raíces Yjs `attributes`/`relations`, incluidos proyección, saneado y restauración desde snapshots.
- Endpoint `/api/v1/documents/<id>/relations/` y UI `WikiFields`: relaciones salientes y referencias inversas resueltas con autorización por ficha; las relaciones a fichas eliminadas o sin permiso muestran “No disponible” sin devolver ni renderizar título, id u otros datos de destino. Redacción equivalente en proyecciones de snapshots.

### Verificado localmente

- Backend: `ruff check .`, `ruff format --check .`, `manage.py check`, `makemigrations --check --dry-run --settings=config.settings_e2e` y `pytest --ds=config.settings_e2e` (`88 passed`, 5 pruebas nuevas en `tests/test_stage8.py`).
- Colaboración: typecheck, lint, build y `npm test` (`5 passed`, proyección y restauración de atributos y relaciones).
- Frontend: typecheck, lint, build PWA y `npm test` (`9 passed`, diseñador, modelo/validación y campos wiki).

### Verificado localmente

- Backend: `ruff check .`, `ruff format --check .`, `manage.py check`, `makemigrations --check --dry-run --settings=config.settings_e2e` y `pytest --ds=config.settings_e2e` (`88 passed`, 5 nuevas en `tests/test_stage8.py`).
- Colaboración: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` | Sin errores, `5 passed`, build correcto. Incluye proyección y restauración de atributos y relaciones.
- Frontend: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` | Sin errores, `9 passed`, diseñador, modelo/validación y campos wiki. Build PWA generado.
- TypeScript, ESLint y Tailwind CSS v4: `darkMode: 'class'` configurado; variables CSS `coope.*` añadidas; build PWA correcto.

### Pendiente

- No se ejecutó Playwright ni la suite backend sobre PostgreSQL para Etapa 8; no se crearon migraciones ni se modificó producción.
- Arrastrar y soltar libre del diseñador queda `[FUTURO]`; D-7 sobre vistas públicas sigue pendiente.
- **Etapa 9 en curso:** modo oscuro, accesibilidad mejorada, responsive, ciclo papelera/actividad/búsqueda. Se añaden variables CSS `coope.*` y se mejoran labels/ARIA roles.

## [Sin publicar] — 2026-12-26 — Etapa 8: diseñador visual y wiki

## [Sin publicar] — 2026-12-26 — Cierre local de Etapa 7

Se implementaron localmente las invitaciones de workspace, comentarios e historial con restauración.

### Añadido

- Modelos y migraciones para invitaciones, comentarios/hilos, snapshots y operaciones idempotentes de restauración.
- API de invitación por token de un solo uso con expiración, comentarios/respuestas/resolución, snapshots manuales/automáticos, comparación y restauración Owner.
- Retención D-5: 30 snapshots automáticos (incluye pre-restore) + 10 manuales por documento, sin expiración por edad.
- Restauración C4 con bloqueo, copia pre-restore coherente con la proyección Yjs actual, reemplazo de raíces soportadas, avance `content_epoch`, evento stateless y cierre de clientes conectados.
- UI de login/dashboard, administración y aceptación de invitaciones, comentarios e historial; flujo para guardar como copia o descartar una copia local con epoch anterior.
- Corrección del contrato JSON de restauración en colaboración: `ok` ahora es booleano y epoch/revisión son numéricos, compatibles con Django y el cliente.

### Verificado localmente

- Backend: 83 pruebas con SQLite descartable; 6 pruebas específicas de Etapa 7.
- Colaboración: typecheck, lint, build y prueba de restauración C4 con provider WebSocket real.
- Frontend: typecheck, lint, 4 pruebas y build PWA.
- Playwright: 2/2 escenarios de regresión anteriores correctos.
- E2E autenticado local: invitación por correo local sintético aceptada desde la UI; membresía y estado aceptado comprobados. Comentarios/respuestas/resolución, snapshots/comparación/restauración verificados; el contenido restaurado sincronizó en la nube tras resolver el estado local obsoleto.
- SMTP Brevo: autenticación TLS correcta y correo de prueba recibido en el inbox. Algunos tildes aparecieron como `?`; investigar la codificación. No se enviaron invitaciones de prueba a destinatarios externos ni se reenvió el mensaje.
- Ruff, formato, Django check y `makemigrations --check --dry-run` correctos.

### Pendiente

- Investigar la codificación de caracteres del correo; faltan escenarios de cambios IndexedDB offline y restauraciones concurrentes.
- No se desplegó a producción.

## [Sin publicar] — 2026-12-25 — base de Etapa 6

Se añadió la verificación E2E y la infraestructura mínima de cierre del MVP.

### Añadido

- Playwright Chromium y configuración con backend, frontend y SQLite descartable.
- Prueba de modo invitado con IndexedDB y persistencia tras recarga.
- Prueba de dos contextos con registro, workspace, receta, membresía, tokens y revocación.
- GitHub Actions para backend, frontend y colaboración.
- Plantilla `render.yaml` para Django y Hocuspocus.
- Headers y redirects para Cloudflare Pages.
- Gunicorn para el despliegue de Django.

### Verificado

- Playwright: 2/2 pruebas correctas.
- Backend aislado: 77/77 pruebas correctas.
- Frontend: 4/4 Vitest, typecheck, lint y build.
- Backend estático: Ruff, formato y Django check.
- Colaboración: typecheck, lint, 3 pruebas y build.

### Pendiente

- Publicación externa en Render/Cloudflare con dominios y credenciales reales.
- Aprobar el flujo 16.4 contra el entorno desplegado.
- Ejecutar los escenarios concurrentes completos y la auditoría de seguridad de Etapa 10.

## [Sin publicar] — 2026-12-24 — núcleo de Etapa 5

Se implementó el catálogo mínimo de plantillas, el diseño por colección y el contenido estructurado de recetas.

### Añadido

- Catálogo Documento libre y Receta con temas/layouts compatibles.
- Validación de tema/layout según plantilla.
- Diseño por colección con `config_revision` y permisos Owner.
- Inmutabilidad de plantilla cuando una colección tiene contenido.
- Proyección saneada de campos, categorías, ingredientes y pasos.
- Campos estructurados de Receta en Yjs para porciones, tiempos, categorías, ingredientes y pasos.
- Modelo `Asset` y endpoints de URL prefirmada para portadas.
- Límite de 5 MB y formatos JPEG, PNG y WebP con validación de tipo real.
- Bucket privado `coopedocs-covers` creado en Neon Object Storage de Ohio.

### Verificado

- Backend: 77 pruebas totales y 6 pruebas específicas de plantillas.
- Bucket Neon verificado en `aws-us-east-2`.
- Frontend: typecheck, lint, 4 pruebas y build PWA.
- Colaboración y backend conservan sus verificaciones previas.

### Pendiente

- Validación visual/E2E de la interfaz especializada.
- Galería y filtros completos serán validados con la interfaz de Etapa 6.
- D-1, D-2, D-4, S-1, S-2 y S-4 quedaron confirmados.

## [Sin publicar] — 2026-12-24 — núcleo de Etapa 4

Se implementó la base segura de colaboración y persistencia en nube.

### Añadido

- JWT EdDSA de colaboración firmado por Django con `kid`, audiencia, expiración y claims de documento/rol/epoch.
- Endpoint `POST /api/v1/documents/{id}/collab-token/` con CSRF y resolución de rol efectivo.
- Contrato interno C1 con autorización por secreto, estado activo, epoch, esquema y estado Yjs.
- Modelos `DocumentPermission`, `DocumentState` y `DocumentProjection`.
- Persistencia interna atómica de estado binario, revisión, proyección y título.
- `onAuthenticate`, carga inicial Yjs, guardado con `onStoreDocument`, stateless `persisted` y awareness saneado en Hocuspocus.
- Revalidación periódica de permisos y rutas C2/C3 de revocación.
- Push C2 desde cambios de membresía/workspace y C3 desde logout.
- Editor frontend `CloudEditor` con `HocuspocusProvider`, IndexedDB, Tiptap Collaboration y estado de guardado.

### Verificado

- Backend: 71 pruebas totales y 5 pruebas específicas de colaboración.
- Colaboración: typecheck, lint, 3 pruebas y build.
- Frontend: typecheck, lint, 4 pruebas y build PWA.
- Migraciones Stage 4 aplicadas a Neon de desarrollo.

### Pendiente a Etapa 6

- Prueba real con dos navegadores autenticados y dos contextos.
- Concurrencia ofensiva con roles, revocación activa y caída de Neon.
- Playwright, persistencia inter-proceso y escenarios de seguridad completos.

## [Sin publicar] — 2026-12-24 — cierre de Etapa 3

Se implementó el editor local, el modo invitado y la persistencia local.

### Añadido

- Modelos Django `Collection` y `Document` con migración aplicada a Neon de desarrollo.
- Endpoints de colecciones y CRUD documental con paginación, búsqueda, aislamiento y idempotencia por UUID.
- Colección `General` creada automáticamente con cada workspace.
- Editor Tiptap 3 sobre `Y.Doc`, con título, cuerpo enriquecido y persistencia `y-indexeddb`.
- Interfaz de documentos locales para invitados con aviso de pérdida y borrado.
- Registro desde el frontend e importación seleccionada de documentos locales como metadatos.
- PWA con `vite-plugin-pwa` y Workbox, manifiesto y service worker.

### Verificado

- Backend: 66 pruebas totales en verde; 7 pruebas específicas de Etapa 3.
- Ruff, formato y `manage.py check` correctos.
- Frontend: typecheck, lint, 4 pruebas y build PWA correctos.
- Migraciones completas sin cambios pendientes.

### Diferido

- Sincronización en nube, JWT, Hocuspocus Provider, presencia, persistencia colaborativa y confirmación de guardado permanecen en la Etapa 4.

## [Sin publicar] — 2026-12-24 — cierre de Etapa 2

Se completó el cierre verificable de cuentas y espacios.

### Corregido

- La actualización de miembros valida primero el rol solicitado: `owner` devuelve `400` como elección no asignable, mientras degradar o eliminar al propietario devuelve `409`.
- La prueba OpenAPI solicita JSON explícitamente y ahora valida correctamente los endpoints de autenticación y workspaces.
- Se añadió la extensión OpenAPI para la autenticación por cookie/CSRF y serializadores de respuesta para los health checks.

### Confirmado

- S-3: los permisos directos solo amplían el rol efectivo del workspace.
- Workspaces aislados por membresía.
- El propietario no puede ser degradado ni eliminado.
- CSRF aplicado a mutations autenticadas.

### Verificado

- Backend: 59 pruebas pasaron sobre la rama Neon de pruebas.
- Ruff check y formato correctos.
- `manage.py check` sin issues.
- Frontend: typecheck, lint, 3 pruebas y build correctos.
- Colaboración: typecheck, lint, 3 pruebas y build correctos.

## [Sin publicar] — 2026-12-24 — cierre de Etapa 1 con Neon

Verificación real de la base técnica sobre Neon.

### Verificado

- `manage.py migrate` completó sin migraciones pendientes usando `DATABASE_URL_DIRECT`.
- `manage.py showmigrations` confirmó aplicadas las migraciones de cuentas, workspaces y módulos Django.
- `manage.py runserver 127.0.0.1:8000 --noreload` inició contra la base configurada.
- `GET /api/v1/health/` respondió `200 {"status":"ok","service":"api"}`.
- `GET /api/v1/health/ready/` respondió `200 {"status":"ok","service":"api","database":"ok"}`.
- README, progreso operativo y pruebas registraron el cierre de la Etapa 1.

### Estado

- Etapa 1 completada.
- El rol restringido `coopedocs_collab` permanece para las Etapas 2/4.
- No se inició la implementación adicional de la Etapa 3.
- Se detiene antes del cierre de la Etapa 2 a la espera de autorización.

## [Sin publicar] — 2026-12-24 — 23.3: base histórica de Etapa 1

Implementación de la base de la Etapa 1 y cierre de la preparación (Etapa 0). La Etapa 1 queda **en curso/bloqueada por Neon**: faltan credenciales, ramas/rol, migraciones reales, arranque con `runserver` y readiness `200`. No se inició la Etapa 2.

### Añadido

- **Backend (`backend/`):** proyecto Django 5.2.20 + DRF 3.18.3 con `config/settings.py` (carga `.env` raíz, CORS, Neon con `DISABLE_SERVER_SIDE_CURSORS=True`), `config/health.py` (liveness sin base y readiness con `SELECT 1`), `config/urls.py` en `/api/v1/health/` y `/api/v1/health/ready/`, `manage.py`, WSGI/ASGI, `requirements.txt`, `requirements-dev.txt`, `pyproject.toml` y `tests/test_health.py` + `tests/test_settings.py`.
- **Selección pooler/directa:** `settings.resolve_database_url()` usa `DATABASE_URL_DIRECT` para `migrate`, `makemigrations`, `showmigrations`, `sqlmigrate` y `dbshell`, y `DATABASE_URL` (pooler) para ejecución normal; con pruebas unitarias.
- **Colaboración (`collaboration/`):** `src/app.ts` con Hocuspocus 4.11 + crossws sobre `node:http`, `GET /health/`, 404/400 JSON y cierre ordenado (`hocuspocus.destroy()` + `adapter.close()`); `src/server.ts` con carga opcional de `.env` raíz, señales de apagado y mensajes de arranque; `tests/server.test.ts` con health, 404 y sincronización Yjs entre dos providers reales.
- **Frontend (`frontend/`):** SPA base React 19.3.1 + TypeScript 6.0.3 + Vite 8.4.5 + Tailwind 4.3.5, proxy `/api` → `127.0.0.1:8000`, panel de estado de API con estados de carga/ok/error y botón «Reintentar», estilos oscuros; pruebas RTL/Vitest (`src/App.test.tsx`).
- **Raíz:** `.env.example` (variables de Etapa 1 y previstas, con placeholders), `README.md` (requisitos, configuración, arranque, comandos, endpoints y checklist de Neon), `docs/TESTING.md` (estrategia, resultados y pendientes).
- **Documentación:** actualizaciones en `docs/PROJECT_PROGRESS.md` (reescrito conforme a ERS §0.2), `docs/DECISIONS.md` (ADR-014 y estados), `docs/ARCHITECTURE.md` (estado real, entorno, estructura, variables, apagado, etapas), `docs/COLLABORATION.md` (solo esqueleto base implementado) y este `CHANGELOG.md`.

### Cambiado

- `.gitignore`: añade `.env`/`.env.*` (salvo `.env.example`), `.venv`, `__pycache__`, caches de pytest/Ruff/cobertura, `node_modules`, `frontend/dist`, `collaboration/dist`, `*.tsbuildinfo` y logs; conserva las entradas originales.
- `docs/DECISIONS.md`: D-3 confirmada (Ohio, `us-east-2`); ADR-014 ampliado con Node 24, versiones instaladas, estrategia de ramas Neon y Docker postergado.
- `docs/ARCHITECTURE.md`: estado actualizado tras 23.3; D-3 confirmada; estructura real de `frontend/`, `backend/`, `collaboration/`, `docs/TESTING.md`, `.env.example` y README; `DATABASE_URL_DIRECT` para migraciones; apagado de Hocuspocus según implementación base.
- `docs/COLLABORATION.md`: encabezado y notas de estado aclaran que solo existe el esqueleto de Etapa 1, sin auth, persistencia, proyección ni C1–C4.

### Verificado

- Backend: `ruff check .` y `ruff format --check .` correctos; `manage.py check` sin issues; `pytest` → **11 passed** (3 health + 8 selección de URL; `11 passed in 0.72s` en la verificación final).
- Colaboración: `npm run typecheck`, `npm run lint`, `npm test` → **3 passed**, `npm run build` correctos (tras añadir la carga de `.env` en `server.ts`).
- Frontend: `npm run typecheck`, `npm run lint`, `npm test` → **3 passed**, `npm run build` correctos.
- Integración HTTP local (arnés temporal con Django WSGI real + colaboración compilada + Vite + proxy): liveness API `200`, readiness sin Neon `503`, collab health `200`, collab 404 JSON, frontend `200` HTML, proxy `/api` `200`. Ver `docs/TESTING.md` §3.2. Reejecutada en la verificación final con los mismos 6 resultados.
- Verificación documental final: enlaces relativos y anclas, bloques de código, 12 encabezados de ERS §0.2 y caracteres corruptos sin errores; `.env` local ignorado por Git y sus valores excluidos de la documentación.
- `manage.py runserver` sin Neon falló antes de abrir el puerto por `check_migrations()` contra `127.0.0.1:5432` sin SSL; no se parcheó el comportamiento.

### No realizado / bloqueado

- No hay credenciales de Neon; el `.env` local es una copia exacta de `.env.example` con placeholders; no se crearon ramas `dev`/`test` ni el rol `coopedocs_collab`; no se ejecutaron migraciones reales ni se obtuvo readiness `200`; la Etapa 1 no está cerrada.
- No se instalaron ni implementaron dependencias de etapas futuras (Tiptap, PWA, router, query, formularios, zod, drf-spectacular, JWT, Playwright, S3).
- No se ejecutaron pruebas de concurrencia L1–L5, E2E, de seguridad §10.4 ni con Neon real.
- No se creó `docker-compose.yml` (Docker postergado), no hay `shared/`, `infra/` ni `scripts/`, y no se inicializó Git ni se hicieron commits (decisión del usuario).
- No se resolvieron D-1, D-2, D-4, D-5, D-7 ni los supuestos S-1 a S-6; no se inició la Etapa 2.

---

## [Sin publicar] — 2026-12-24 — 23.1/23.2: análisis inicial y diseño documental

Sesión histórica de análisis (23.1) y diseño colaborativo (23.2), sin implementación.

### Añadido

- `docs/ARCHITECTURE.md`: análisis de partida con estado del repositorio y entorno, resumen del MVP, arquitectura lógica, fuentes de verdad, stack, versiones candidatas consultadas sin instalar, dependencias previstas, carpetas propuestas, límites de Neon y hosting, variables previstas, seguridad, riesgos, plan de etapas y pendientes.
- `docs/COLLABORATION.md`: diseño de arquitectura colaborativa (23.2) con conexión, reconexión, JWT, `onAuthenticate`, autorización y revocación, sincronización, forma del Y.Doc, awareness, persistencia y proyección, inicialización única, guardado confirmado, restauración/`content_epoch` [V1], contrato C1–C4, secuencias, fallos, 26 escenarios de prueba, fuentes y trazabilidad §17.
- `docs/DECISIONS.md`: 13 decisiones aceptadas en la ERS, 12 propuestas de 23.2, pendientes D-1 a D-5/D-7 y supuestos S-1 a S-6; D-6 y D-8 decididos.
- `docs/PROJECT_PROGRESS.md`: primer estado operativo (todo 0 %, sin código).
- `docs/CHANGELOG.md`: primer registro del repositorio.

### No realizado en esa sesión

- No se implementó código, no se instalaron dependencias, no se ejecutaron pruebas de aplicación ni se creó `docs/TESTING.md`.
- No se inicializó Git ni se configuraron credenciales, ramas Neon o buckets S3.
- No se resolvieron D-1, D-2, D-3, D-4, D-5, D-7 ni S-1 a S-6.

---

No hubo entradas anteriores al 2026-12-24: la ERS v2.1 era el único documento de referencia.
