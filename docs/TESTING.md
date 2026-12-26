# Coope Docs — Pruebas

Documento operativo de estrategia, comandos y resultados, requerido por la ERS §0.2. El estado general del proyecto está en [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md); el diseño de pruebas concurrentes de Etapa 4 está en [COLLABORATION.md](COLLABORATION.md) §14 y no se duplica aquí.

## 1. Estado actual

- **Etapas 0–8 implementadas localmente**; las migraciones y las 83 pruebas backend PostgreSQL de Etapa 7 pasaron en la rama Neon schema-only `etapa-7-test`. Pasaron flujos E2E autenticados dirigidos y el correo SMTP de prueba llegó al inbox; algunos tildes aparecieron como `?` y la causa queda pendiente de investigar. Etapa 8 se validó con pruebas enfocadas (88 backend en SQLite, 5 colaboración, 9 frontend) sin E2E visual ni PostgreSQL propios.
- La base técnica de backend, colaboración y frontend está implementada y verificada.
- Neon de desarrollo fue verificado con migraciones, `runserver` y readiness `200`.
- Neon de pruebas ejecutó la suite completa de Etapa 2: 59 pruebas backend en verde.
- Etapa 7 aplicó migraciones y ejecutó 83 pruebas PostgreSQL en `etapa-7-test`, una rama schema-only sin filas de producción; esta característica de Neon está en Beta.
- La colaboración Yjs, la proyección y la revocación ya tienen implementación; los flujos UI autenticados dirigidos de Etapa 7 pasaron. Faltan escenarios completos de concurrencia y offline.
- Permanecen pendientes partes de las pruebas de seguridad de la ERS §10.4 y los 26 escenarios de §16.2.

## 2. Herramientas y comandos

### Backend (`backend/`)

```powershell
.\.venv\Scripts\ruff.exe check .
.\.venv\Scripts\ruff.exe format --check .
.\.venv\Scripts\python.exe manage.py check
.\.venv\Scripts\python.exe -m pytest
```

Configuración: `backend/pyproject.toml` (pytest-django, Ruff). Las pruebas usan `APIClient` de DRF y no requieren base: mockean `config.health.database_is_ready`.

### Colaboración (`collaboration/`)

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

Las pruebas usan Vitest, `HocuspocusProvider` real con `WebSocket` (Node 24) y `Y.Doc`; no requieren base de datos.

### Frontend (`frontend/`)

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

Las pruebas usan Vitest + React Testing Library + jsdom y mockean `fetch`; no requieren backend levantado.

## 3. Resultados ejecutados — 2026-12-24

### 3.1 Verificación estática y pruebas unitarias

| Módulo | Comando | Resultado |
|---|---|---|
| Backend | `ruff check .` | `All checks passed!` |
| Backend | `ruff format --check .` | `10 files already formatted` |
| Backend | `manage.py check` | `System check identified no issues (0 silenced).` |
| Backend | `pytest tests/test_health.py tests/test_settings.py` | `11 passed in 0.76s` (health y selección pooler/directa) |
| Backend | `pytest` | `59 passed in 263.37s` sobre la rama Neon de pruebas; incluye autenticación, workspaces, permisos y OpenAPI |
| Backend | `pytest tests/test_documents.py` | `7 passed in 113.51s`; CRUD, idempotencia, aislamiento y roles |
| Backend | `pytest` | `66 passed in 344.71s`; suite completa al cerrar Etapa 3 |
| Backend | `pytest tests/test_collaboration.py` | `5 passed in 85.38s`; JWT, mismatch de esquema, C1 interno y persistencia |
| Backend | `pytest` | `71 passed in 394.30s`; suite completa al cerrar el núcleo de Etapa 4 |
| Backend | `pytest tests/test_templates.py` | `6 passed in 90.07s`; catálogo, diseño, proyección, categorías y portadas |
| Backend | `pytest` | `77 passed in 437.16s`; suite completa al cerrar el núcleo de Etapa 5 |
| Backend | `pytest --ds=config.settings_e2e` | `77 passed in 4.37s` sobre SQLite descartable |
| Frontend | `npm run test:e2e` | `2 passed in 27.9s`; invitado/IndexedDB y dos contextos con tokens y revocación |
| Colaboración | `npm run typecheck` | Sin errores (ejecutado tras añadir la carga de `.env` en `src/server.ts`) |
| Colaboración | `npm run lint` | Sin errores |
| Colaboración | `npm test` | `3 passed` (`tests/server.test.ts`) |
| Colaboración | `npm run build` | Compilación correcta a `dist/` |
| Frontend | `npm run typecheck` | Sin errores |
| Frontend | `npm run lint` | Sin errores |
| Frontend | `npm test` | `4 passed` (`src/App.test.tsx`) |
| Frontend | `npm run build` | Build de producción correcto en `dist/` |

Pruebas unitarias existentes:

La verificación final de cierre de sesión reejecutó todos los comandos de esta tabla con los mismos resultados en verde (11/11, 3/3 y 3/3). En el arnés HTTP se forzó `DATABASE_URL` a una URL local sin base accesible para que el readiness `503` fuera inmediato y determinista; los seis resultados fueron los mismos.

- **Backend (11):** liveness `200` sin consultar base; readiness `200` con base mockeada disponible; readiness `503` con base mockeada no disponible; selección de URL directa para `migrate`, `makemigrations`, `showmigrations`, `sqlmigrate`, `dbshell`; URL pooler para `runserver`/`pytest`; fallback a `DATABASE_URL` si falta `DATABASE_URL_DIRECT`; fallback a la URL por defecto si falta `DATABASE_URL`.
- **Colaboración (3):** `GET /health/` → `200` JSON con `Cache-Control: no-store`; ruta desconocida → `404 {"error":"not_found"}`; sincronización de texto Yjs entre dos `HocuspocusProvider` conectados al servidor real (`Hola Coope Docs`). El manejo de URL inválida (`400`) existe en `src/app.ts`, pero no tiene prueba propia.
- **Frontend (3):** éxito del health check con payload válido; error de red y reintento exitoso; payload inesperado (`status: "degraded"`) tratado como error.

### 3.2 Verificación HTTP local integrada (sin Neon)

Se ejecutó un arnés temporal con el Python del venv (fuera del repositorio) que sirvió la aplicación WSGI real de Django con `wsgiref` en `127.0.0.1:8000`, levantó el servidor de colaboración compilado (`node dist/server.js`) en `127.0.0.1:1234` y Vite en `127.0.0.1:5173`. Resultados:

| Comprobación | Resultado esperado | Resultado obtenido |
|---|---|---|
| `GET http://127.0.0.1:8000/api/v1/health/` | `200` | `200 {"status":"ok","service":"api"}` |
| `GET http://127.0.0.1:8000/api/v1/health/ready/` (sin Neon) | `503` | `503 {"status":"unavailable","service":"api","database":"unavailable"}` |
| `GET http://127.0.0.1:1234/health/` | `200` | `200 {"status":"ok","service":"collaboration"}` |
| `GET http://127.0.0.1:1234/desconocido` | `404` JSON | `404 {"error":"not_found"}` |
| `GET http://127.0.0.1:5173/` | `200` HTML | `200`, `text/html`, `<title>Coope Docs</title>` presente |
| `GET http://127.0.0.1:5173/api/v1/health/` (proxy Vite → Django) | `200` | `200 {"status":"ok","service":"api"}` |

El arnés no forma parte de la aplicación ni sustituye la ejecución normal; se usó porque `runserver` exige una base alcanzable al arrancar. Los tres procesos se cerraron al terminar y los puertos 8000/1234/5173 quedaron libres. La verificación final de cierre de sesión lo reejecutó con los mismos 6 resultados.

#### Intento con `runserver`

- `manage.py runserver 127.0.0.1:8000 --noreload` **no llegó a abrir el puerto**: Django ejecuta `check_migrations()` al iniciar y falló con `django.db.utils.OperationalError` al intentar conectarse a `127.0.0.1:5432` (hay un servicio `postgres.exe` local escuchando en 5432 que no ofrece SSL, la URL por defecto exige `sslmode=require` y no hay credenciales de la aplicación).
- Este es el comportamiento esperado sin Neon. No se parcheó Django para saltarlo; la verificación real de arranque queda pendiente al completar `.env` con Neon.

### 3.3 Verificación de Etapa 7 — 2026-12-25 y 26

| Módulo | Comando/escenario | Resultado |
|---|---|---|
| Backend | `ruff check .`, `ruff format --check .`, `manage.py check --settings=config.settings_e2e`, `makemigrations --check --dry-run --settings=config.settings_e2e` | Sin errores; sin cambios de modelo pendientes de migración. |
| Backend | `pytest --ds=config.settings_e2e` | 83 pruebas correctas en SQLite descartable. |
| Backend | `pytest tests/test_stage7.py --ds=config.settings_e2e` | 6 pruebas correctas: ciclo de invitación, permisos de comentario, retención/comparación, snapshots automáticos y restore idempotente/proyección pre-restore. |
| Colaboración | `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` | Typecheck/lint/build correctos; 4 pruebas, incluida ruta C4 con Yjs/provider real, cambio de epoch, notificaciones y cierre del cliente conectado. |
| Frontend | `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` | Typecheck/lint/build correctos; 4 pruebas. Build PWA generado. |
| Frontend | `npm run test:e2e` | 2/2 escenarios Playwright anteriores pasan con los cambios de Etapa 7. |
| E2E autenticado local | Invitación: backend de correo local, registro de propietario/destinatario sintéticos, aceptación desde la UI | Correcto: invitación marcada `accepted` y membresía con rol `commenter` comprobada. El correo se mantuvo en backend local; no se envió a un destinatario externo. |
| E2E autenticado local | Comentarios/respuestas/resolución, snapshots/comparación y restore en UI | Correcto: tras resolver el estado local de epoch anterior, se recargó el documento restaurado; contenido esperado visible y estado “Guardado en la nube”. |
| SMTP | Autenticación Brevo SMTP con TLS y un correo de prueba autorizado | Autenticación correcta; el usuario confirmó que llegó al inbox. Algunos caracteres acentuados aparecieron como `?`; causa pendiente de investigar. No reenviar automáticamente. |
| Neon | Crear `etapa-7-test` con `neon branches create --schema-only --no-secrets` | Rama schema-only lista; `.env` local intacto y producción sin cambios. La modalidad schema-only está en Beta y no copia filas. |
| Backend | `manage.py migrate --noinput` con URL directa de `etapa-7-test` | Todas las migraciones aplicadas: accounts, admin, auth, contenttypes, documents, sessions y workspaces. |
| Backend | `manage.py migrate --check` con URL directa de `etapa-7-test` | Terminó con código 0; no quedaron migraciones pendientes. |
| Backend | `pytest` con `DATABASE_URL_DIRECT_TEST` apuntando a `etapa-7-test` | 83/83 correctas sobre PostgreSQL (`83 passed in 651.26s`). |

Las pruebas SQLite siguen siendo útiles para la suite local rápida; la validación PostgreSQL de Etapa 7 se ejecutó aparte en una rama schema-only que no copia filas de producción. Esto no valida casos con datos preexistentes ni sustituye la matriz completa de concurrencia/seguridad. Los flujos UI dirigidos de invitación, comentarios e historial/restauración sí se ejercitaron localmente. El correo SMTP de prueba llegó al inbox; el problema observado en los tildes queda abierto. No se hizo despliegue.

### 3.4 Verificación de Etapa 8 — 2026-12-26

| Módulo | Comando/escenario | Resultado |
|---|---|---|
| Backend | `ruff check .`, `ruff format --check .`, `manage.py check`, `makemigrations --check --dry-run --settings=config.settings_e2e` | Sin errores; 65 archivos formateados; sin cambios de modelo pendientes de migración. |
| Backend | `pytest --ds=config.settings_e2e` | `88 passed in 10.92s` en SQLite descartable (5 pruebas nuevas respecto de Etapa 7). |
| Backend | `pytest tests/test_templates.py tests/test_stage8.py --ds=config.settings_e2e` | Catálogo con `wiki`; diseñador Owner-only con `config_revision`, publicación, validación de componentes/ajustes y reset; proyección saneada de atributos tipados y relaciones; resolución autorizada de relaciones salientes/inversas sin títulos ni `targetId` para fichas eliminadas, de otra colección o sin permiso; redacción de proyecciones de snapshots. |
| Colaboración | `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` | Sin errores; `5 passed`; incluye proyección de `attributes`/`relations` y su restauración desde snapshot. |
| Frontend | `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` | Sin errores; `9 passed`; incluye validación Zod del diseño, reordenación por teclado, vista previa antes de publicar, restauración de defaults, conflicto `409`, y campos wiki sin exponer ids/títulos no disponibles. Build PWA generado. |
| Playwright | `npm run test:e2e` | **No ejecutado** en esta ronda: `playwright.config.ts` lanza `run_e2e.bat` (no autorizado por riesgo de borrar `backend/e2e.sqlite3`). |

Etapa 8 no añade migraciones ni dependencias. No se ejecutó la suite contra PostgreSQL ni se creó rama de pruebas nueva; el estado de producción y `backend/e2e.sqlite3` se conservó.

## 4. Cobertura por niveles (ERS §16)

| Nivel | Alcance | Estado |
|---|---|---|
| L1 — Yjs puro | Semántica CRDT, updates duplicados/fuera de orden | Parcial; conversión/reemplazo Yjs cubiertos por prueba C4, matriz completa pendiente |
| L2 — Hocuspocus real | Auth, readOnly, awareness, persistencia, proyección, revocación, epoch | Parcial; health, sincronización básica y restore C4 local; falta validar Hocuspocus integrado con PostgreSQL y los casos auth/offline/concurrencia |
| L3 — API y contrato | DRF, permisos, tokens, C1–C4, diseño y relaciones | Parcial; suites backend y endpoints internos, incluyendo invitaciones/comentarios/snapshots/restore, diseñador y relaciones autorizadas, en SQLite de prueba |
| L4 — E2E navegador | Playwright, IndexedDB, service worker, dos contextos | Playwright de etapas anteriores 2/2; flujos UI dirigidos de invitación, comentarios e historial/restauración de Etapa 7 verificados localmente; Etapa 8 cubierta con pruebas de componentes RTL, sin Playwright nuevo. Faltan escenarios offline/concurrentes de la matriz completa. |
| L5 — Operación | Reinicios ordenado/abrupto, suspensión de Neon, cuotas | No iniciado (Etapas 4, 6 y 10) |

Los 26 escenarios de concurrencia y las pruebas de seguridad están diseñados en [COLLABORATION.md](COLLABORATION.md) §14 y ERS §16.2/§10.4; ninguno está automatizado todavía.

## 5. Evidencia de cierre de la Etapa 1 (Neon)

Ejecutado el 2026-12-24:

1. `manage.py migrate` finalizó con `No migrations to apply.` usando `DATABASE_URL_DIRECT`.
2. `manage.py showmigrations` confirmó las migraciones de `accounts`, `admin`, `auth`, `contenttypes`, `sessions` y `workspaces` como aplicadas.
3. `manage.py runserver 127.0.0.1:8000 --noreload` abrió el servidor contra Neon.
4. `GET /api/v1/health/` respondió `200 {"status":"ok","service":"api"}`.
5. `GET /api/v1/health/ready/` respondió `200 {"status":"ok","service":"api","database":"ok"}`.
6. El servidor fue detenido tras la verificación.

El rol restringido `coopedocs_collab`, los `GRANT` mínimos y su prueba quedan para las Etapas 2/4, cuando exista el esquema colaborativo completo.

## 6. Limitaciones y criterios

- Las migraciones y la suite PostgreSQL de Etapa 7 se verificaron en Neon `etapa-7-test`, rama schema-only sin filas copiadas de producción. No se ejecutó sobre producción ni se probaron migraciones con un clon con datos.
- No hay Docker ni `psql`/`pg_dump`/`pg_restore`; el `postgres.exe` local en 5432 no está configurado para la app (sin SSL y sin credenciales conocidas).
- La suite de Etapa 7 usa SQLite descartable; las pruebas frontend mockean HTTP; la prueba C4 local usa un mock del contrato Django interno, no Neon.
- El build y lint de frontend/colaboración validan TypeScript y empaquetado; los E2E UI dirigidos y las pruebas de componentes de Etapa 8 no sustituyen la matriz completa de concurrencia, seguridad y offline ni un E2E visual del diseñador y la wiki.
- Etapa 8 no se ejecutó contra PostgreSQL ni mediante Playwright: `run_e2e.bat` no se invocó sin autorización y `backend/e2e.sqlite3` se conservó intacto. Arrastrar y soltar libre del diseñador queda marcado `[FUTURO]` conforme a la ERS.
- SMTP Brevo autenticó y el correo de prueba llegó al inbox, pero algunos tildes aparecieron como `?`; falta investigar la codificación. La prueba de invitación E2E usó el backend de correo local, no envió una invitación externa. No reenviar correo sin autorización.
- No se usan secretos reales en pruebas; los ejemplos de URL en `tests/test_settings.py` son ficticios (`ep-example...`).
- No se registran resultados sin haber ejecutado el comando correspondiente; cualquier nueva prueba debe añadir fecha, comando y salida real.
