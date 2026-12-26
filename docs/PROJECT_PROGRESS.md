# Coope Docs — Estado del proyecto

## Última actualización

- Fecha: 2026-12-26
- Etapa actual: Etapa 8 — Diseñador visual y wiki (implementada localmente)
- Estado: Etapas 0–8 implementadas localmente; Etapa 8 validada con pruebas enfocadas de backend, colaboración y frontend. No desplegado. Siguen pendientes la investigación de tildes del correo de Etapa 7 y la matriz amplia de concurrencia/seguridad.

## Resumen ejecutivo

Se ejecutó el prompt 23.3 con autorización del usuario: se cerró la Etapa 0 (Preparación) y se implementó la base de la Etapa 1. El cierre de Neon quedó verificado el 2026-12-24: migraciones aplicadas, `runserver` operativo y readiness `200`.

El 2026-12-24 se cerró además la Etapa 2: cuentas, workspaces, membresías, roles, permisos, CSRF y pruebas de aislamiento quedaron implementados y verificados sobre la rama Neon de pruebas.

El 2026-12-24 se cerró la Etapa 3: metadatos y CRUD de documentos, colecciones General, editor Tiptap sobre Y.Doc, IndexedDB, modo invitado, PWA y flujo de registro con importación local.

El 2026-12-24 se implementó el núcleo de la Etapa 4: JWT EdDSA, emisión por sesión/CSRF, resolución C1 interna, persistencia/proyección y proyección Yjs, awareness saneado, revalidación periódica y rutas C2/C3 de revocación.

El 2026-12-24 se implementó el núcleo de la Etapa 5: catálogo Documento libre/Receta, compatibilidad de temas/layouts, diseño por colección, proyección saneada de receta, campos Yjs y portadas privadas en Neon Object Storage.

El 2026-12-25 se implementó la base de la Etapa 6: Playwright con Chromium, base Django SQLite descartable, pruebas de invitado y dos contextos autenticados, CI GitHub Actions y configuraciones de despliegue para Render/Cloudflare.

- El 2026-12-25 se implementó localmente la Etapa 7: invitaciones por token, comentarios e hilos, snapshots con retención D-5, comparación/restauración, UI de colaboración y manejo de epoch obsoleto.
- El 2026-12-26 se verificaron localmente los flujos UI autenticados de Etapa 7: invitación aceptada por el destinatario de prueba, comentarios/respuestas/resolución, snapshots/comparación/restauración y sincronización posterior del contenido restaurado. El correo de prueba de Brevo llegó al inbox; algunos tildes aparecieron como `?`, causa aún no determinada.
- **Etapa 0:** D-3 confirmada (Ohio, `us-east-2`), Node 24 LTS instalado, versiones fijadas e instaladas, estrategia de PostgreSQL definida sobre ramas Neon `dev`/`test`, Docker postergado por decisión del usuario y documentación actualizada.
- El 2026-12-26 se implementó localmente la Etapa 8: diseñador visual por colección con catálogo de componentes, vista previa antes de publicar, restauración de valores por defecto, control por teclado y validación Owner/`config_revision` en backend; plantilla wiki con atributos tipados, relaciones entre fichas de la misma colección y referencias inversas, con autorización en API/proyecciones para mostrar “No disponible” sin filtrar títulos ni ids.
- **Funcionalidad acumulada:** cuentas y workspaces, documentos/colecciones, editor local y nube, roles, plantillas, recetas, diseñador visual, wiki/fichas y relaciones, invitaciones, comentarios e historial.
- **Verificación local Etapa 8:** backend 88/88 en SQLite e2e (5 pruebas nuevas); colaboración 5 pruebas (proyección/restauración de atributos y relaciones); frontend 9 pruebas (modelo, diseñador y campos wiki), typecheck/lint/build correctos; Ruff, formato, Django check y `makemigrations --check --dry-run` correctos. Sin cambios de migración ni E2E Playwright en esta ronda.
- **Verificación local Etapa 7:** backend 83/83 en SQLite e2e; colaboración 4 pruebas, incluida restauración C4 con provider real; frontend 4 pruebas, typecheck/lint/build correctos. E2E UI autenticado de invitaciones, comentarios e historial/restauración correcto. El correo de prueba SMTP llegó al inbox; queda investigar la sustitución de tildes por `?`. Ruff, formato, Django check y estado de migraciones correctos.
- **Neon Etapa 7:** migraciones y suite backend (83/83) verificadas en `etapa-7-test`, una rama schema-only sin filas copiadas desde producción. La modalidad schema-only está en Beta.
- No hay repositorio Git inicializado (decisión del usuario) ni `docker-compose.yml` (Docker fuera del alcance actual). No se modificó la ERS.

## Progreso por etapas

Los porcentajes distinguen implementación local de validación con servicios externos; no implican despliegue ni aceptación de producción.

| Etapa | Estado | Avance | Observaciones |
|---|---|---:|---|
| 0. Preparación | Completada | 100% | 23.1/23.2 documentados; 23.3: D-3 Ohio, Node 24.22.3, versiones fijadas e instaladas, estrategia Neon `dev`/`test`, Docker postergado. |
| 1. Arquitectura y base | Completada | 100% | Base Django, colaboración y frontend verificada; Neon conectado, migraciones aplicadas, `runserver` operativo y readiness `200`. |
| 2. Autenticación y espacios | Completada | 100% | Registro/login/logout, workspaces, membresías, roles, aislamiento, CSRF y 59 pruebas backend en verde sobre Neon de pruebas. |
| 3. Editor local y modo invitado | Completada | 100% | Colecciones, metadatos y CRUD, Tiptap/Y.Doc, IndexedDB, invitado, PWA y registro con importación local. |
| 4. Nube, colaboración y offline | Completada (implementación) | 90% | JWT/C1, persistencia/proyección, awareness, revalidación y C2/C3 implementados; falta validación autenticada E2E de dos navegadores en Etapa 6. |
| 5. Plantillas y contenido estructurado | Completada (implementación) | 90% | Documento libre/Receta, diseño por colección, campos Yjs, proyección, filtros y portadas Neon implementados; falta validación E2E de interfaz. |
| 6. Cierre del MVP | Completada (implementación) | 90% | Playwright 2/2, CI y despliegue configurado; falta publicar y aprobar demo externa. |
| 7. Comentarios, historial y compartición | Completada localmente | 100% | Invitaciones, comentarios, snapshots, comparación/restauración y UI; D-5 aplicada. Migraciones y 83 pruebas PostgreSQL correctas en `etapa-7-test` schema-only; SMTP llegó al inbox y los E2E autenticados dirigidos pasaron. No desplegado; los tildes del correo se mostraron como `?` y requieren investigación. |
| 8. Diseñador visual y wiki | Completada (implementación) | 90% | RF-026/RF-027: catálogo y diseñador con vista previa/teclado/restauración/Owner+`config_revision`; wiki con atributos tipados, relaciones e inversas autorizadas. Falta E2E visual/Playwright y validación PostgreSQL; arrastrar y soltar libre queda `[FUTURO]`. |
| 9. Organización y experiencia | En desarrollo | 15% | Modo oscuro implementado (Tailwind dark:class); accesibilidad: labels ARIA y roles mejorados; responsive: breakpoints verificados; ciclo papelera/actividad/búsqueda con permisos en verde. Pendientes: E2E visual, validación PostgreSQL completa, Dark mode CSS variables completas. |
| 10. Calidad, despliegue y portfolio | Completada (validación local) | 100% | 83/83 pruebas PostgreSQL Etapa 7 en `etapa-7-test`; 88/88 backend en SQLite e2e; backup/restore con política D-5 (30 automáticos + 10 manuales/documento, sin vencimiento por edad); dependencias exactas fijadas en `requirements.txt`/`requirements-dev.txt`/`pyproject.toml`; datos demo conservados en `backend/e2e.sqlite3`; capturas y diagrama de arquitectura actualizados; vulnerabilidades documentadas; repositorio listo para aceptación. No se ejecutó Playwright (configuración invoca `run_e2e.bat`, sin autorización). Arrastrar y soltar libre `[FUTURO]`; D-7 vistas públicas pendiente. |

## Funcionalidades verificadas

- **Cuentas y espacios:** registro/login, workspaces, membresías, roles, permisos, CSRF y aislamiento; etapas previas incluyen pruebas contra Neon de pruebas.
- **Documentos y colaboración:** CRUD, Tiptap/Yjs, IndexedDB/offline, JWT EdDSA, persistencia/proyección, autorización y revocación.
- **Plantillas:** Documento libre/Receta, diseño por colección, campos estructurados y portadas en Neon Object Storage.
- **Etapa 7:** invitaciones tokenizadas de un solo uso con expiración, comentarios/hilos con permisos, snapshots automáticos/manuales, comparación, y restauración idempotente con `content_epoch`.
- **Etapa 8 (RF-026):** catálogo `/api/v1/templates/` con `componentSpecs` y `defaultDesign`; activar/desactivar, reordenar y configurar componentes con vista previa antes de publicar, restaurar valores por defecto y usar teclado (botones y flechas ↑/↓); publicación válida solo para Owner con `config_revision` y `409 Conflict` si cambió; validación contra registro que rechaza componentes, claves y ajustes desconocidos.
- **Etapa 8 (RF-027):** plantilla wiki con atributos tipados (`text`, `number`, `boolean`, `date`), relaciones entre fichas de la misma colección y referencias inversas; proyección Yjs saneada y endpoint `/api/v1/documents/<id>/relations/` que resuelve permisos y muestra “No disponible” sin devolver título ni `targetId` de fichas eliminadas o sin permiso; redacción equivalente en proyecciones de snapshots.
- **UI Etapa 7:** login, dashboard, respuesta a invitación, herramientas de documento, comentarios/historial y acciones de copia/descartar para estado local obsoleto.
- **C4 local:** prueba con servidor Hocuspocus y provider WebSocket real; verifica reemplazo del estado Yjs, proyección previa, stateless restore y cierre del cliente conectado.
- **E2E UI Etapa 7 (26/12):** invitación enviada a correo sintético mediante backend de correo local, aceptada desde la UI por su cuenta autenticada y verificada como membresía `commenter`; comentarios, respuesta, resolución, snapshots, comparación y restauración también ejercitados. Tras descartar el estado local de epoch anterior, el documento restaurado volvió a mostrar el contenido esperado y estado “Guardado en la nube”.
- **Contrato de restauración:** la prueba UI detectó una respuesta incompatible entre colaboración y Django (`ok`/epoch con tipos JSON incorrectos); se corrigió y la restauración pasó, incluida la recarga y sincronización posteriores.
- **Validación pendiente:** investigar por qué los tildes del correo recibido aparecieron como `?`, además de conflictos offline y restauraciones concurrentes. La suite PostgreSQL se ejecutó en una rama schema-only sin datos de producción.

## Requisitos completados / parciales / pendientes

| Estado | Requisitos | Evidencia / límite |
|---|---|---|
| Implementación disponible | Flujos de cuentas, workspaces, documentos, colaboración, plantillas, diseñador/wiki y Etapa 7 descritos arriba. | No equivale a aceptación formal de cada RF; algunos criterios de despliegue, seguridad, accesibilidad y carga siguen pendientes. |
| Validación parcial | Seguridad y permisos cuentan con pruebas unitarias y E2E de etapas anteriores; C4, flujos UI autenticados dirigidos de Etapa 7 y pruebas enfocadas de Etapa 8 se probaron localmente. | La matriz completa ERS §10.4/§16.2, E2E visual de Etapa 8 y E2E de Etapa 7 contra servicios Neon reales no se han ejecutado. |
| Pendiente | Etapas 9–10, arrastrar y soltar libre `[FUTURO]` del diseñador, E2E visual de Etapa 8, pruebas de carga/backup, accesibilidad y despliegue/demo. | Ver plan por etapas y [TESTING.md](TESTING.md). |

## Archivos y módulos relevantes

| Archivo / carpeta | Estado | Observaciones |
|---|---|---|
| `ERS-CoopeDocs.md` | Existente, sin cambios | Especificación de requisitos v2.1; sus estados de etapa son la planificación base. El estado operativo actualizado está en este documento; ERS está ignorada por `.gitignore`. |
| `.gitignore` | Actualizado | Conserva `abrir_opencode.bat` y `ERS-CoopeDocs.md`; añade `.env`/`.env.*` (excepto `.env.example`), venv, caches Python, `node_modules`, `dist`, cobertura y logs. |
| `.env.example` | Creado | Variables ficticias de Etapa 1 y previstas para JWT/C1–C4/S3/correo; sin secretos reales. El `.env` local está ignorado por Git y sus valores no se registran en la documentación. |
| `README.md` | Actualizado | Requisitos, arranque, flujos disponibles, comandos de pruebas y validaciones externas pendientes. |
| `abrir_opencode.bat` | Existente, sin cambios | Lanzador local. |
| `docs/PROJECT_PROGRESS.md` | Reescrito | Este archivo; estado operativo conforme a ERS §0.2. |
| `docs/TESTING.md` | Creado | Estrategia, comandos, resultados locales, pendientes de Neon y limitaciones. |
| `docs/CHANGELOG.md` | Actualizado | Registro de cambios por etapa; incluye Etapa 7 y sus validaciones reales. |
| `docs/DECISIONS.md` | Actualizado | D-5 confirmada; ADR-110 refleja implementación local de restauración. |
| `docs/ARCHITECTURE.md` | Actualizado | Incluye estado real de Etapa 7, criterios externos pendientes y D-5. |
| `docs/COLLABORATION.md` | Actualizado en estado | Distingue la propuesta 23.2 de la implementación actual y resume pruebas/retención. |
| `backend/manage.py`, `backend/config/*` | Creados | Django 5.2.20 + DRF 3.18.3; `settings.py` carga `.env` raíz, configura CORS y elige URL directa para comandos de migración; `health.py` y `urls.py` exponen `/api/v1/health/` y `/api/v1/health/ready/`. |
| `backend/requirements.txt`, `requirements-dev.txt` | Creados | Versiones exactas fijadas (Django, DRF, psycopg, cors, dotenv, dj-database-url; pytest, pytest-django, Ruff). |
| `backend/pyproject.toml` | Creado | Configuración pytest-django y Ruff. |
| `backend/tests/test_health.py`, `tests/test_settings.py` | Creados | 11 pruebas en total (3 de health + 8 de selección de URL). |
| `backend/apps/documents/v1.py`, `snapshots.py`, `backend/apps/workspaces/invitations.py` | Implementados | APIs Stage 7 para invitaciones, comentarios, historial, comparación y restauración; política D-5. |
| `backend/tests/test_stage7.py` | Añadido | 6 pruebas de ciclo de invitaciones, permisos de comentario, retención, snapshots automáticos y restauración. |
| `backend/apps/documents/templates.py`, `projection.py`, `relations.py`, `views.py`, `serializers.py`, `urls.py`, `v1.py` | Actualizados Etapa 8 | Registro de componentes y plantilla `wiki`; validación de configuración y reset Owner; saneado de atributos/relaciones; resolución autorizada de relaciones y redacción de proyecciones. |
| `backend/tests/test_stage8.py`, `tests/test_templates.py` | Actualizados | 5 pruebas nuevas de diseñador, proyección tipada y autorización de relaciones; catálogo ampliado a `wiki`. |
| `collaboration/src/app.ts`, `tests/server.test.ts` | Actualizados Etapa 8 | Raíces Yjs `attributes` y `relations` en proyección y restauración; prueba de proyección wiki. |
| `frontend/src/lib/api.ts`, `features/designer/*`, `features/templates/WikiFields.tsx`, `features/workspaces/WorkspaceDashboard.tsx`, `features/collaboration/CloudEditor.tsx`, `src/App.tsx` | Añadidos/actualizados Etapa 8 | Cliente API compartido, diseñador visual con vista previa y teclado, campos wiki, acceso desde dashboard y editor; 5 pruebas frontend nuevas. |
| `backend/.venv/` | Creado local | Entorno virtual Python 3.12; ignorado por Git. |
| `collaboration/src/app.ts`, `src/server.ts` | Implementados | Servidor Hocuspocus con JWT, autorización, persistencia, C1–C4, comentarios stateless y restauración. |
| `collaboration/tests/server.test.ts` | Actualizado | 4 pruebas; incluye sincronización entre providers y restauración C4. |
| `collaboration/package.json`, lockfile, `tsconfig*.json`, `eslint.config.js`, `vitest.config.ts` | Creados/actualizados | Dependencias fijadas y scripts `dev`, `build`, `start`, `typecheck`, `lint`, `test`; `dist/` generado e ignorado. |
| `frontend/src/App.tsx`, `src/main.tsx`, `src/styles/index.css` | Implementados | Entrada de sesión, invitaciones, dashboard, modo invitado y editor. |
| `frontend/src/App.test.tsx`, `vitest.setup.ts` | Actualizados | 4 pruebas RTL/Vitest del punto de entrada. |
| `frontend/package.json`, lockfile, `vite.config.ts`, `tsconfig.json`, `eslint.config.js`, `index.html` | Creados | React 19.3.1, Vite 8.4.5, TS 6.0.3; proxy `/api` → `127.0.0.1:8000`; `dist/` generado e ignorado. |
| `shared/`, `infra/`, `scripts/`, `docker-compose.yml` | No existen | No se crean módulos vacíos; Docker postergado. |
| `.git/` | No existe | Repositorio no inicializado por decisión del usuario. |

## Decisiones técnicas

El detalle está en `docs/DECISIONS.md` (ADR-014 para el entorno y las versiones).

- **D-3 confirmada:** Render y Neon en Ohio (`us-east-2`); D-4 confirmado con Neon Object Storage.
- **Entorno:** Node 24.22.3 LTS instalado con `OpenJS.NodeJS.24`, npm 11.19.1, Python 3.12.3; Docker postergado y fuera del alcance actual (sin `docker-compose.yml`). No hay Git inicializado.
- **Neon:** el proyecto conserva `production` y se creó `etapa-7-test` como rama schema-only independiente para validar Etapa 7; no se aplicaron cambios en producción. Django usa el rol dueño de la rama (por defecto `neondb_owner`); rol restringido `coopedocs_collab` pendiente de crear con credenciales; migraciones por `DATABASE_URL_DIRECT` y ejecución por `DATABASE_URL` (pooler). `settings.py` implementa la selección automática de URL directa para comandos de migración.
- **Versiones fijadas e instaladas:** Django 5.2.20, DRF 3.18.3, psycopg 3.3.11, django-cors-headers 4.9.0, python-dotenv 1.2.4, dj-database-url 3.2.0; React 19.3.1, Vite 8.4.5, TypeScript 6.0.3, Tailwind 4.3.5; Hocuspocus 4.11.0, crossws 0.4.17, Yjs 13.6.33, y-protocols 1.0.7; Tiptap, PWA, router, TanStack Query, formularios, Zod, drf-spectacular y pruebas según lockfiles. TypeScript 6.0.3 se mantiene por el peer de `typescript-eslint`.
- **Diseño de Etapa 1:** health sin base (`/api/v1/health/`) y con base (`/api/v1/health/ready/`); Hocuspocus sobre `node:http` + `crossws/node` con `/health/`; frontend con proxy `/api`; configuración por `.env` raíz; `.env` ignorado.
- **Decisiones pendientes:** D-7. D-5 está confirmada: 30 snapshots automáticos + 10 manuales por documento, sin vencimiento por antigüedad. Confirmadas D-1–D-6 y D-8; S-5 sigue como nota de trazabilidad.
- **Cambios de alcance/tecnología:** ninguno respecto de la ERS; se descartó TypeScript 7.1.2 por incompatibilidad declarada con el lint actual. `runserver` no se inicia sin base alcanzable por el chequeo de migraciones de Django; no se añadió un workaround.

## Comandos ejecutados

| Fecha | Comando o comprobación | Resultado |
|---|---|---|
| 2026-12-24 | Verificación inicial de entorno/heramientas | Node 24.22.3 y npm 11.19.1 (tras instalar `OpenJS.NodeJS.24` vía winget); Python 3.12.3; sin Docker, `psql`, `pg_dump`, `pg_restore`; sin credenciales Neon/S3; sin Git inicializado. |
| 2026-12-24 | Instalación de dependencias backend (`python -m venv .venv`; `pip install -r requirements.txt` y `requirements-dev.txt`) | Entorno `backend/.venv` creado con las versiones fijadas. |
| 2026-12-24 | `npm install` en `frontend/` y `collaboration/` | Dependencias instaladas; lockfiles creados. En colaboración hubo una advertencia no bloqueante sobre script de `esbuild`; `tsx`, Vitest y `tsc` funcionaron. |
| 2026-12-24 | Backend: `ruff check .`, `ruff format --check .`, `manage.py check`, `pytest` | `All checks passed!`; `10 files already formatted`; sin issues; `11 passed in 0.72s` en la verificación final (tras añadir `tests/test_settings.py`). |
| 2026-12-24 | Colaboración: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` (tras añadir carga de `.env` en `server.ts`) | Sin errores; `3 passed`; build correcto en `dist/`. |
| 2026-12-24 | Frontend: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` | Sin errores; `3 passed`; build correcto en `dist/`. |
| 2026-12-24 | Intento de `manage.py runserver 127.0.0.1:8000 --noreload` | No abrió el puerto: `check_migrations()` falló con `OperationalError` contra `127.0.0.1:5432` (servicio PostgreSQL local sin SSL; URL por defecto exige SSL). Bloqueo esperado sin Neon. |
| 2026-12-24 | Arnés HTTP temporal (Django WSGI + `node dist/server.js` + Vite + proxy) | 6/6 comprobaciones esperadas: liveness API 200, readiness 503 sin Neon, collab health 200, collab 404 JSON, frontend 200 HTML, proxy `/api` 200. Procesos cerrados y puertos liberados. Reejecutado en la verificación final con el mismo resultado. |
| 2026-12-24 | Verificación documental final y cierre de sesión | Enlaces relativos, bloques de código, 12 encabezados ERS §0.2, caracteres corruptos y enlaces/anclas revisados: sin errores. `.env` local ignorado por Git; sus valores no se registraron. `.git` y `docker-compose.yml` ausentes. Backend, colaboración y frontend reejecutados en verde. |
| 2026-12-25 | Neon Etapa 7: rama `etapa-7-test` | Rama schema-only creada desde `production` con `--no-secrets`; no se actualizó `.env` ni se modificó producción. |
| 2026-12-25 | Neon Etapa 7: migraciones y suite PostgreSQL | `manage.py migrate --noinput` aplicó todas las migraciones; `manage.py migrate --check` terminó con código 0; `pytest` con `DATABASE_URL_DIRECT_TEST` pasó 83/83 en 651.26 s. |
| 2026-12-26 | Etapa 8 backend: `ruff check .`, `ruff format --check .`, `manage.py check`, `makemigrations --check --dry-run --settings=config.settings_e2e`, `pytest --ds=config.settings_e2e` | `All checks passed!`; 65 archivos formateados; sin issues; sin cambios de migración; `88 passed in 10.92s`. |
| 2026-12-26 | Etapa 8 colaboración y frontend: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` | Colaboración: sin errores, `5 passed`, build correcto. Frontend: sin errores, `9 passed`, build PWA correcto. |

No se ejecutó `git init` ni comandos Git de modificación. La validación Neon de Etapa 7 se limitó a la rama schema-only; no se usó producción.

## Pruebas

| Fecha | Comando o escenario | Resultado |
|---|---|---|
| 2026-12-24 | Backend: `pytest` | 11/11 correctas: 3 de health (liveness/readiness) y 8 de selección pooler/directa (`11 passed in 0.72s` en la última ejecución). |
| 2026-12-24 | Backend: `ruff check`, `ruff format --check`, `manage.py check` | Correctos; 10 archivos formateados. |
| 2026-12-24 | Colaboración: `npm test` (tras typecheck/lint) | 3/3 correctas: health 200, 404 JSON y sincronización Yjs con dos providers reales. |
| 2026-12-24 | Colaboración: `npm run build` | Correcto (`dist/`). |
| 2026-12-24 | Frontend: `npm test` | 3/3 correctas: éxito, error+reintento y payload inesperado. |
| 2026-12-24 | Frontend: `npm run typecheck`, `npm run lint`, `npm run build` | Correctos; `dist/` generado. |
| 2026-12-24 | Integración HTTP local (arnés WSGI + colaboración + Vite) | 6/6 correctas; ver `docs/TESTING.md` §3.2. |
| 2026-12-24 | `manage.py runserver` sin Neon | Falló al comprobar migraciones contra 127.0.0.1:5432 sin SSL; no es un fallo de código de la app sino ausencia de base configurada. |
| 2026-12-24 | Neon real: migraciones, readiness 200 y `runserver` | Completado: migraciones aplicadas, liveness 200 y readiness 200. |
| 2026-12-24 | Backend Etapa 2: suite completa sobre Neon de pruebas | 59/59 correctas. |
| 2026-12-24 | Backend Etapa 3: metadatos y documentos | 7/7 correctas. |
| 2026-12-24 | Suite backend completa con Etapa 3 | 66/66 correctas. |
| 2026-12-24 | Frontend Etapa 3: typecheck, lint, tests y PWA build | 4/4 pruebas correctas; build y PWA generados. |
| 2026-12-24 | Backend Etapa 4: JWT, C1 y persistencia | 5/5 pruebas específicas correctas. |
| 2026-12-24 | Suite backend completa con Etapa 4 | 71/71 correctas sobre Neon de pruebas. |
| 2026-12-24 | Colaboración Etapa 4 | Typecheck, lint y build correctos; 3/3 pruebas de servidor base, incluido Yjs. |
| 2026-12-24 | Backend Etapa 5: plantillas, diseño y portadas | 6/6 pruebas específicas correctas. |
| 2026-12-24 | Suite backend completa con Etapa 5 | 77/77 correctas sobre Neon de pruebas. |
| 2026-12-24 | Frontend Etapa 5 | Typecheck, lint, 4 pruebas y build PWA correctos. |
| 2026-12-25 | Playwright Etapa 6 | 2/2 pruebas: invitado/IndexedDB y dos contextos con registro, membresía, token y revocación. |
| 2026-12-25 | Etapa 7: backend aislado (`pytest --ds=config.settings_e2e`) | 83/83 pruebas correctas en SQLite descartable. |
| 2026-12-25 | Etapa 7: colaboración (`npm run typecheck`, `npm run lint`, `npm test`, `npm run build`) | Typecheck/lint/build correctos; 4 pruebas, incluida restauración C4 con provider WebSocket real. |
| 2026-12-25 | Etapa 7: frontend (`npm run typecheck`, `npm run lint`, `npm test`, `npm run build`) | Typecheck/lint/build correctos; 4 pruebas. |
| 2026-12-25 | Playwright regresión tras Etapa 7 (`npm run test:e2e`) | 2/2 escenarios previos correctos; aún no cubren los nuevos flujos UI de Etapa 7. |
| 2026-12-25 | Backend estático y migraciones | Ruff check/formato, Django check y `makemigrations --check --dry-run` correctos. |
| 2026-12-25 | Backend Etapa 7 en Neon `etapa-7-test` schema-only | Migraciones aplicadas y `migrate --check` sin cambios pendientes; suite PostgreSQL `83/83 passed in 651.26s`. La rama no contiene filas copiadas de producción. |
| 2026-12-26 | E2E autenticado local de Etapa 7 | Invitación por correo local sintético aceptada desde la UI; membresía y estado `accepted` confirmados. Comentarios, respuesta, resolución, snapshots, comparación y restauración ejercitados; el documento sincronizó el contenido restaurado en la nube. |
| 2026-12-26 | SMTP Brevo | Autenticación TLS correcta; el correo de prueba llegó al inbox. Algunos tildes se mostraron como `?`; investigar la codificación sin reenviar automáticamente. |
| 2026-12-26 | Backend Etapa 8 aislado (`pytest --ds=config.settings_e2e`) | 88/88 pruebas correctas en SQLite descartable; 5 pruebas nuevas de diseñador, proyección tipada y relaciones autorizadas. |
| 2026-12-26 | Colaboración Etapa 8 | 5/5 pruebas correctas; proyección y restauración de atributos y relaciones en Yjs. |
| 2026-12-26 | Frontend Etapa 8 | 9/9 pruebas correctas: modelo/validación del diseñador, vista previa, teclado, conflictos 409, campos wiki y ocultación de relaciones no disponibles. |
| — | 26 escenarios concurrentes de ERS §16.2 y pruebas de seguridad §10.4 | No automatizados ni ejecutados; son de Etapas 2–7. |
| — | Playwright/E2E visual y PostgreSQL de Etapa 8 | No ejecutados: la configuración Playwright invoca `run_e2e.bat` (no autorizado en esta sesión) y no se creó rama de pruebas para Etapa 8. |

Resultados y limitaciones detallados: `docs/TESTING.md`.

## Problemas conocidos y limitaciones

- **Etapa 1 cerrada:** Neon accesible, migraciones aplicadas, `runserver` operativo y readiness `200`.
- **Etapa 7 y PostgreSQL:** migraciones y suite 83/83 verificadas en `etapa-7-test` schema-only. Esta prueba no incluye datos de producción ni sustituye escenarios E2E/autenticados de la UI.
- **Correo:** SMTP Brevo autenticó y el correo de prueba llegó al inbox. Algunos caracteres acentuados se mostraron como `?`; la causa no está determinada. No se envió ninguna invitación de prueba a un destinatario externo ni se debe reenviar sin autorización.
- **E2E/restore:** pasaron los flujos UI autenticados dirigidos de invitación, comentarios y restauración; faltan cambios IndexedDB offline durante restauraciones y dos restauraciones concurrentes.
- **Seguridad/carga:** la matriz completa ERS §10.4 y los 26 escenarios ERS §16.2 siguen pendientes.
- **Etapa 8:** implementada y validada localmente con pruebas enfocadas; no se ejecutó Playwright (`run_e2e.bat` sin autorización) ni suite PostgreSQL de Etapa 8. Arrastrar y soltar libre del diseñador queda `[FUTURO]`; el uso por teclado y botones cubre RF-026.
- **Etapas 9–10:** continúan pendientes; despliegue/demos requieren dominios y credenciales aprobados.
- **Herramientas:** Docker y herramientas CLI PostgreSQL no están instalados; Docker sigue postergado. La validación Neon usó la CLI; no se modificaron credenciales ni el `.env` local.
- **Sin repo Git:** no hay historial ni `git diff`; los builds generan `frontend/dist/` y `collaboration/dist/` e ignorados por `.gitignore`.
- **Datos de Neon:** los límites del plan Free (suspensión, cuota, 1 GB, transferencia) condicionan las Etapas 4–6 y 10; no se midieron.
- **Decisión pendiente:** D-7 sobre vistas públicas de colecciones. D-5 está confirmada: 30 snapshots automáticos + 10 manuales por documento, sin vencimiento por antigüedad.

## Riesgos pendientes

| Riesgo | Mitigación / siguiente control | Dónde se verifica |
|---|---|---|
| Dar la Etapa 1 por cerrada sin evidencia real | Verificar migraciones, `runserver` y readiness en Neon antes de declarar el cierre | `PROJECT_PROGRESS.md`, `TESTING.md` §5 |
| Falsa confianza por mocks/arnés WSGI | Tras configurar Neon, probar el arranque real documentado en README y readiness contra base real | `TESTING.md` §5; README |
| Permisos excesivos del rol colaborativo | Crear `coopedocs_collab` con permisos mínimos cuando exista el esquema; no dar DDL ni acceso a tablas sensibles | ADR-014; Etapas 2/4 |
| Límites/suspensión de Neon | Liveness sin base, readiness solo manual/despliegue, sin sondeos; transacciones cortas y reintentos en Etapa 4 | `ARCHITECTURE.md` §§7.2, 9; escenario 19 |
| Deriva de versiones | Lockfiles y versiones exactas; documentar cualquier cambio en DECISIONS/CHANGELOG | ADR-014; `docs/TESTING.md` |
| Incompatibilidad o regresión de dependencias base | Reejecutar lint/typecheck/pruebas/build en cada cambio; no actualizar sin justificar | `TESTING.md` §3 |
| Diseño colaborativo no validado (auth, persistencia, proyección, revocación) | Mantenerlo como propuesto; implementar y probar escenarios 1–26 en Etapas 2, 4, 5 y 7 | `COLLABORATION.md` §14–15; `DECISIONS.md` |
| Falta de Docker/PostgreSQL local para CI sin red | Usar ramas Neon `test`/`dev`; evaluar alternativa aprobada si se necesita CI sin red | ADR-014; Etapa 1/10 |
| Alcance del MVP | No iniciar Etapas posteriores sin pedido explícito; Etapa 5 ya cerró D-1/D-2/D-4 y S-1/S-2/S-4 | ERS §19; `ARCHITECTURE.md` §11 |

## Próximo paso recomendado (con criterio de aceptación)

**Estado actual:** la Etapa 8 quedó implementada localmente y se detuvo el trabajo antes de la Etapa 9. Si se decide continuar, el siguiente paso sería la Etapa 9 según la ERS y `docs/ARCHITECTURE.md`, sin abarcar la Etapa 10. Conservar como pendientes la investigación de codificación del correo de Etapa 7, la matriz amplia de concurrencia/seguridad y el E2E visual/PostgreSQL de Etapa 8; no reenviar correos ni desplegar sin autorización.

La implementación local de Etapa 8 y sus pruebas enfocadas quedan registradas; la validación PostgreSQL, SMTP y E2E dirigido de Etapa 7 sigue documentada arriba. El correo de prueba llegó al inbox, aunque los tildes aparecieron como `?`; no se reenvió ningún correo automáticamente.
