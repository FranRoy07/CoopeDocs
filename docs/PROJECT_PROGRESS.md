# Coope Docs — Estado del proyecto

## Última actualización

- Fecha: 2026-12-24
- Etapa actual: Etapa 1 — Arquitectura y base (en curso; bloqueada por credenciales de Neon)
- Estado: En desarrollo (Etapa 0 completada; Etapa 1 parcial, sin aceptación hasta verificar Neon)

## Resumen ejecutivo

Se ejecutó el prompt 23.3 con autorización del usuario: se cerró la Etapa 0 (Preparación) y se implementó la base de la Etapa 1. **La Etapa 1 no está completa**: falta disponer de Neon para crear ramas/rol, ejecutar migraciones, arrancar Django con `runserver` contra una base real y obtener `200` en readiness. No se avanzó a la Etapa 2.

- **Etapa 0:** D-3 confirmada (Ohio, `us-east-2`), Node 24 LTS instalado, versiones fijadas e instaladas, estrategia de PostgreSQL definida sobre ramas Neon `dev`/`test`, Docker postergado por decisión del usuario y documentación actualizada.
- **Etapa 1 implementada localmente:** backend Django con health checks y selección pooler/directa; servidor Hocuspocus 4 base (HTTP health + WebSocket + sincronización Yjs, sin auth ni persistencia); frontend React/Vite/Tailwind base con panel de salud; `.env.example`, `.gitignore`, `README.md`, `docs/TESTING.md` y documentación actualizada.
- **Verificación local:** backend 11 pruebas, frontend 3 y colaboración 3; Ruff, ESLint, `tsc` y builds correctos; verificación HTTP integrada (Django WSGI + colaboración + Vite + proxy) con 6 comprobaciones correctas.
- **Bloqueo:** no hay proyecto/credenciales de Neon. No se crearon ramas `dev`/`test`, rol `coopedocs_collab` ni se ejecutaron migraciones; el `.env` local existe como copia exacta de `.env.example` (solo placeholders, ignorado por Git). `runserver` falla al comprobar migraciones por falta de base alcanzable y readiness devuelve `503`.
- No hay repositorio Git inicializado (decisión del usuario) ni `docker-compose.yml` (Docker fuera del alcance actual). No se modificó la ERS.

## Progreso por etapas

Los porcentajes miden implementación verificada. La Etapa 1 se deja como **Parcial** sin porcentaje numérico hasta verificar Neon, para no presentar como aceptada una etapa cuyo criterio principal está pendiente.

| Etapa | Estado | Avance | Observaciones |
|---|---|---:|---|
| 0. Preparación | Completada | 100% | 23.1/23.2 documentados; 23.3: D-3 Ohio, Node 24.22.3, versiones fijadas e instaladas, estrategia Neon `dev`/`test`, Docker postergado. |
| 1. Arquitectura y base | En curso (bloqueada por Neon) | Parcial | Base de Django, colaboración y frontend implementada y probada localmente; `.env.example`, README, TESTING y docs listos. Falta Neon: ramas, rol, migraciones, `runserver` real y readiness `200`. |
| 2. Autenticación y espacios | Pendiente | 0% | Cuentas, workspaces, membresías, roles y permisos; confirmar S-3 antes. No iniciar sin pedido explícito. |
| 3. Editor local y modo invitado | Pendiente | 0% | Tiptap sobre Y.Doc, IndexedDB, invitado, PWA, metadatos y CRUD; confirmar S-6. |
| 4. Nube, colaboración y offline | Pendiente | 0% | Auth, token JWT, autorización de sala, persistencia, proyección, confirmación de guardado, awareness, reconexión y revocación; implementar y validar `COLLABORATION.md`. |
| 5. Plantillas y contenido estructurado | Pendiente | 0% | Colecciones, plantilla Receta, contenido estructurado, proyección, imágenes, galería, filtros, temas y layouts; requiere D-1, D-2, D-4, S-4 y S-6. |
| 6. Cierre del MVP | Pendiente | 0% | E2E, revisión de permisos y despliegue de demo. |
| 7. Comentarios, historial y compartición | Pendiente | 0% | [V1] Invitaciones, comentarios, snapshots, historial y restauración; requiere D-5. |
| 8. Diseñador visual y wiki | Pendiente | 0% | [V1] Diseñador visual, plantilla wiki, fichas y relaciones. |
| 9. Organización y experiencia | Pendiente | 0% | [V1] Papelera, actividad, búsqueda de contenido, accesibilidad, responsive y modo oscuro. |
| 10. Calidad, despliegue y portfolio | Pendiente | 0% | Pruebas de carga, backup/restore, dependencias, datos demo, capturas, video y diagramas. |

## Funcionalidades verificadas

- **Backend — liveness:** `GET /api/v1/health/` responde `200 {"status":"ok","service":"api"}` sin consultar la base; comprobado con prueba unitaria y HTTP real sobre la app WSGI de Django.
- **Backend — readiness:** `GET /api/v1/health/ready/` ejecuta `SELECT 1`; `200` con base disponible y `503 {"status":"unavailable","service":"api","database":"unavailable"}` sin base. El `200` se verificó con la base mockeada en pytest; el `503` se verificó además por HTTP real sin Neon.
- **Backend — configuración Neon:** selección automática de `DATABASE_URL_DIRECT` en `migrate`, `makemigrations`, `showmigrations`, `sqlmigrate` y `dbshell`; `DATABASE_URL` (pooler) para ejecución normal; fallbacks cubiertos por pruebas.
- **Colaboración — salud y HTTP:** `GET /health/` → `200 {"status":"ok","service":"collaboration"}` con `Cache-Control: no-store`; rutas desconocidas → `404 {"error":"not_found"}`. Existe manejo de URL inválida (`400`) en `app.ts`, sin prueba propia; las pruebas ejecutadas cubren health, 404 y sincronización.
- **Colaboración — sincronización Yjs:** dos `HocuspocusProvider` reales conectados al servidor por WebSocket sincronizan un texto (`Hola Coope Docs`) en un `Y.Doc`; sin autenticación ni persistencia, propio del esqueleto de Etapa 1.
- **Frontend — panel de salud:** la página “Coope Docs” muestra “Comprobando el estado de la API…”, “API operativa” o “API no disponible”, permite “Reintentar” y valida el payload `status === 'ok' && service === 'api'`; probado con 3 pruebas RTL/Vitest.
- **Integración local HTTP:** Django WSGI real en 8000, colaboración compilada en 1234 y Vite en 5173; el proxy `/api` de Vite devolvió el liveness de Django con `200`. Detalle en `docs/TESTING.md` §3.2.
- **No verificado todavía:** conexión real a Neon, migraciones, rol restringido, `runserver` contra base real, readiness `200` real, autenticación, persistencia Yjs, proyección, concurrencia, offline, PWA, editor y pruebas de seguridad de la ERS §10.4.

## Requisitos completados / parciales / pendientes

| Estado | Requisitos | Evidencia |
|---|---|---|
| Completados | Ningún RF del MVP, V1 o futuro completado (0). | La Etapa 1 solo aporta base técnica y health checks, no funcionalidades de usuario. |
| Parciales | RNF-006 (mantenibilidad): TypeScript estricto, lint (Ruff/ESLint), formato, pruebas y lockfiles en la base. RNF-003 (seguridad): solo preparación inicial (CORS configurable y secretos por `.env`; sin auth, CSRF de negocio, rate limiting ni HTTPS). RNF-005: una sola instancia de colaboración prevista en la arquitectura, sin prueba de carga. | `backend/pyproject.toml`, `frontend/package.json`, `collaboration/package.json`, `docs/TESTING.md` §3; no cubre el sistema completo. |
| Pendientes [MVP] | RF-001, RF-002, RF-004, RF-005 (parte MVP), RF-006, RF-007, RF-008, RF-009, RF-010, RF-011, RF-014, RF-015, RF-021, RF-022, RF-023, RF-024, RF-025, RF-028, RF-029, RF-030. | Planificados en la ERS y resumidos en `ARCHITECTURE.md` §2; sin implementar. |
| Pendientes [V1] | RF-003, RF-005 (invitaciones), RF-012, RF-013, RF-016, RF-017, RF-018, RF-026, RF-027. | Sin implementar. |
| Pendientes [FUTURO] | RF-019, RF-020 y mejoras futuras asociadas. | Sin implementar ni comprometidas. |
| Pendientes [RNF] | RNF-001, RNF-002, RNF-003 (resto), RNF-004, RNF-005 (prueba), RNF-007, RNF-008, RNF-009, RNF-010, RNF-011. | Sin verificar en ejecución; solo hay base parcial de RNF-006 y preparación de RNF-003. |

No se marcó ningún RF como completado o parcial (ERS §0.1.9). Las pruebas obligatorias de seguridad de la ERS §10.4 no se ejecutaron; no hay autenticación ni recursos privados todavía.

## Archivos y módulos relevantes

| Archivo / carpeta | Estado | Observaciones |
|---|---|---|
| `ERS-CoopeDocs.md` | Existente, sin cambios | Especificación v2.1; ignorada por `.gitignore`. |
| `.gitignore` | Actualizado | Conserva `abrir_opencode.bat` y `ERS-CoopeDocs.md`; añade `.env`/`.env.*` (excepto `.env.example`), venv, caches Python, `node_modules`, `dist`, cobertura y logs. |
| `.env.example` | Creado | Variables ficticias de Etapa 1 y previstas para JWT/C1–C4/S3/correo; sin secretos reales. Existe un `.env` local idéntico a este ejemplo (solo placeholders, ignorado por Git). |
| `README.md` | Creado | Requisitos, configuración, arranque de los tres módulos, comandos de pruebas, endpoints y checklist pendiente de Neon. |
| `abrir_opencode.bat` | Existente, sin cambios | Lanzador local. |
| `docs/PROJECT_PROGRESS.md` | Reescrito | Este archivo; estado operativo conforme a ERS §0.2. |
| `docs/TESTING.md` | Creado | Estrategia, comandos, resultados locales, pendientes de Neon y limitaciones. |
| `docs/CHANGELOG.md` | Actualizado | Registro de 23.1/23.2 y entrada nueva de 23.3. |
| `docs/DECISIONS.md` | Actualizado | ADR-014 con entorno/versiones/Neon; estados obsoletos corregidos; propuestas 23.2 siguen pendientes. |
| `docs/ARCHITECTURE.md` | Actualizado | Estado real tras 23.3, entorno, estructura de carpetas, variables, apagado y plan de etapas; D-3 confirmada. |
| `docs/COLLABORATION.md` | Actualizado en estado | Aclara que solo existe el esqueleto base de Etapa 1; el diseño de Etapa 4 sigue sin implementar. |
| `backend/manage.py`, `backend/config/*` | Creados | Django 5.2.20 + DRF 3.18.3; `settings.py` carga `.env` raíz, configura CORS y elige URL directa para comandos de migración; `health.py` y `urls.py` exponen `/api/v1/health/` y `/api/v1/health/ready/`. |
| `backend/requirements.txt`, `requirements-dev.txt` | Creados | Versiones exactas fijadas (Django, DRF, psycopg, cors, dotenv, dj-database-url; pytest, pytest-django, Ruff). |
| `backend/pyproject.toml` | Creado | Configuración pytest-django y Ruff. |
| `backend/tests/test_health.py`, `tests/test_settings.py` | Creados | 11 pruebas en total (3 de health + 8 de selección de URL). |
| `backend/.venv/` | Creado local | Entorno virtual Python 3.12; ignorado por Git. |
| `collaboration/src/app.ts`, `src/server.ts` | Creados | Servidor Hocuspocus 4.11 + crossws sobre `node:http`; health y 404 JSON; carga `.env` raíz; apagado ordenado; sin auth/persistencia. |
| `collaboration/tests/server.test.ts` | Creado | 3 pruebas: health, 404 y sincronización Yjs entre providers reales. |
| `collaboration/package.json`, lockfile, `tsconfig*.json`, `eslint.config.js`, `vitest.config.ts` | Creados/actualizados | Dependencias fijadas y scripts `dev`, `build`, `start`, `typecheck`, `lint`, `test`; `dist/` generado e ignorado. |
| `frontend/src/App.tsx`, `src/main.tsx`, `src/styles/index.css` | Creados | SPA base con panel de estado de API, estados de carga/error y reintento; Tailwind 4. |
| `frontend/src/App.test.tsx`, `vitest.setup.ts` | Creados | 3 pruebas RTL/Vitest. |
| `frontend/package.json`, lockfile, `vite.config.ts`, `tsconfig.json`, `eslint.config.js`, `index.html` | Creados | React 19.3.1, Vite 8.4.5, TS 6.0.3; proxy `/api` → `127.0.0.1:8000`; `dist/` generado e ignorado. |
| `shared/`, `infra/`, `scripts/`, `docker-compose.yml` | No existen | No se crean módulos vacíos; Docker postergado. |
| `.git/` | No existe | Repositorio no inicializado por decisión del usuario. |

## Decisiones técnicas

El detalle está en `docs/DECISIONS.md` (ADR-014 para el entorno y las versiones).

- **D-3 confirmada:** Render y Neon en Ohio (`us-east-2`); D-4 (Object Storage/S3) sigue pendiente para Etapa 5.
- **Entorno:** Node 24.22.3 LTS instalado con `OpenJS.NodeJS.24`, npm 11.19.1, Python 3.12.3; Docker postergado y fuera del alcance actual (sin `docker-compose.yml`). No hay Git inicializado.
- **Neon:** ramas `dev` y `test`; Django usa el rol dueño de la rama (por defecto `neondb_owner`); rol restringido `coopedocs_collab` pendiente de crear con credenciales; migraciones por `DATABASE_URL_DIRECT` y ejecución por `DATABASE_URL` (pooler). `settings.py` implementa la selección automática de URL directa para comandos de migración.
- **Versiones fijadas e instaladas:** Django 5.2.20, DRF 3.18.3, psycopg 3.3.11, django-cors-headers 4.9.0, python-dotenv 1.2.4, dj-database-url 3.2.0; React 19.3.1, Vite 8.4.5, TypeScript 6.0.3 (no 7.1.2 por peer de `typescript-eslint`), Tailwind 4.3.5; Hocuspocus 4.11.0, crossws 0.4.17, Yjs 13.6.33, y-protocols 1.0.7; pruebas y lint según ADR-014. Las dependencias de etapas futuras (Tiptap, PWA, router, query, formularios, zod, drf-spectacular) quedan planificadas, no instaladas.
- **Diseño de Etapa 1:** health sin base (`/api/v1/health/`) y con base (`/api/v1/health/ready/`); Hocuspocus sobre `node:http` + `crossws/node` con `/health/`; frontend con proxy `/api`; configuración por `.env` raíz; `.env` ignorado.
- **Decisiones pendientes (sin resolver por inferencia):** D-1, D-2, D-4, D-5 y D-7; supuestos S-1 a S-6. S-3 debe confirmarse antes de la Etapa 2; D-1, D-2, D-4, S-4 y S-6 antes de Etapas 3/5; D-5 antes de Etapa 7; D-7 antes de V1. D-6, D-8 y D-3 ya están decididos.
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
| 2026-12-24 | Verificación documental final y cierre de sesión | Enlaces relativos, bloques de código, 12 encabezados ERS §0.2, caracteres corruptos y enlaces/anclas revisados: sin errores. `.env` local idéntico a `.env.example`, solo placeholders y sin secretos; `.git` y `docker-compose.yml` ausentes. Backend, colaboración y frontend reejecutados en verde. |

No se ejecutó `git init` ni comandos Git de modificación. No se ejecutaron migraciones reales ni pruebas contra Neon.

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
| — | Neon real: migraciones, readiness 200, rol restringido y `runserver` | No ejecutadas: faltan credenciales/rama de Neon. |
| — | 26 escenarios concurrentes de ERS §16.2 y pruebas de seguridad §10.4 | No automatizados ni ejecutados; son de Etapas 2–7. |

Resultados y limitaciones detallados: `docs/TESTING.md`.

## Problemas conocidos y limitaciones

- **Bloqueo por Neon (Etapa 1):** no hay credenciales ni proyecto/rama accesible; no se pudieron crear ramas `dev`/`test`, rol `coopedocs_collab`, ejecutar migraciones ni verificar readiness `200` ni `runserver`.
- **`runserver` sin base no arranca:** Django comprueba migraciones al iniciar y falla antes de abrir el puerto. La verificación HTTP de la app se hizo con un arnés WSGI temporal; no sustituye el arranque real.
- **PostgreSQL local no configurado:** existe un servicio `postgres.exe` escuchando en `127.0.0.1:5432`, sin SSL y con credenciales desconocidas; la app exige `sslmode=require` y la estrategia acordada es Neon. No se usó ni se modificó. No hay `psql`, `pg_dump` ni `pg_restore` en PATH.
- **Docker ausente y postergado:** no hay `docker-compose.yml`; no se probó PostgreSQL local en contenedor.
- **Colaboración solo esqueleto:** sin auth, autorización, persistencia, proyección ni C1–C4; la sincronización probada es entre providers sin seguridad. El diseño completo sigue en Etapa 4.
- **`.env` sin credenciales reales:** el `.env` local es copia exacta de `.env.example` con placeholders e ignorado por Git; no contiene secretos ni URLs de Neon. Completar `DATABASE_URL*` es imprescindible para iniciar Django; los secretos reales deben quedar solo en `.env` local.
- **Pruebas parciales:** backend mockea la base; frontend mockea `fetch`; la integración fue HTTP sin navegador real. No hay E2E, Playwright, PWA, IndexedDB ni pruebas concurrentes todavía.
- **Sin repo Git:** no hay historial ni `git diff`; los builds generan `frontend/dist/` y `collaboration/dist/` e ignorados por `.gitignore`.
- **Datos de Neon:** los límites del plan Free (suspensión, cuota, 1 GB, transferencia) condicionan las Etapas 4–6 y 10; no se midieron.
- **Pendientes de decisión:** D-1, D-2, D-4, D-5, D-7 y S-1 a S-6; S-3 antes de Etapa 2; D-1/D-2/D-4/S-4/S-6 antes de Etapa 5 (S-6 también Etapa 3); D-5 antes de Etapa 7; D-7 antes de V1.

## Riesgos pendientes

| Riesgo | Mitigación / siguiente control | Dónde se verifica |
|---|---|---|
| Dar la Etapa 1 por cerrada sin Neon | Mantener estado parcial; no pasar a Etapa 2 hasta migrar, arrancar `runserver` y obtener readiness `200` | `PROJECT_PROGRESS.md`, `TESTING.md` §5 |
| Falsa confianza por mocks/arnés WSGI | Tras configurar Neon, probar el arranque real documentado en README y readiness contra base real | `TESTING.md` §5; README |
| Permisos excesivos del rol colaborativo | Crear `coopedocs_collab` con permisos mínimos cuando exista el esquema; no dar DDL ni acceso a tablas sensibles | ADR-014; Etapas 2/4 |
| Límites/suspensión de Neon | Liveness sin base, readiness solo manual/despliegue, sin sondeos; transacciones cortas y reintentos en Etapa 4 | `ARCHITECTURE.md` §§7.2, 9; escenario 19 |
| Deriva de versiones | Lockfiles y versiones exactas; documentar cualquier cambio en DECISIONS/CHANGELOG | ADR-014; `docs/TESTING.md` |
| Incompatibilidad o regresión de dependencias base | Reejecutar lint/typecheck/pruebas/build en cada cambio; no actualizar sin justificar | `TESTING.md` §3 |
| Diseño colaborativo no validado (auth, persistencia, proyección, revocación) | Mantenerlo como propuesto; implementar y probar escenarios 1–26 en Etapas 2, 4, 5 y 7 | `COLLABORATION.md` §14–15; `DECISIONS.md` |
| Falta de Docker/PostgreSQL local para CI sin red | Usar ramas Neon `test`/`dev`; evaluar alternativa aprobada si se necesita CI sin red | ADR-014; Etapa 1/10 |
| Alcance del MVP | No iniciar Etapas 2+ sin pedido explícito; confirmar supuestos antes de Etapa 5 | ERS §19; `ARCHITECTURE.md` §11 |

## Próximo paso recomendado (con criterio de aceptación)

**No avanzar a la Etapa 2.** La Etapa 1 está bloqueada únicamente por Neon y el usuario debe obtener las credenciales para continuar:

1. Disponer de un proyecto Neon en Ohio (`us-east-2`) y ramas `dev` y `test`; obtener las URLs pooler y directa de `dev` y completar `.env` local (sin compartir secretos en el chat ni commitearlos).
2. Ejecutar `manage.py migrate` (usa automáticamente `DATABASE_URL_DIRECT`), confirmar que las migraciones se aplican en la rama `dev`.
3. Crear el rol restringido `coopedocs_collab` en la rama cuando corresponda; no otorgar permisos amplios. Sus `GRANT` finos se definirán y probarán con el esquema en Etapas 2/4.
4. Arrancar `manage.py runserver 127.0.0.1:8000` y verificar `GET /api/v1/health/ready/` → `200 {"status":"ok","service":"api","database":"ok"}`; comprobar también el liveness y, si se desea, el flujo con Vite.
5. Registrar comandos, salidas y fecha en `docs/TESTING.md`, actualizar `PROJECT_PROGRESS.md`, `CHANGELOG.md` y la tabla de etapas de `ARCHITECTURE.md`; solo entonces marcar la Etapa 1 como completada y detenerse.

**Criterio de aceptación de la Etapa 1 (ERS §19):** todo arranca con los comandos documentados; la conexión a Neon funciona (ramas y rol definidos, migraciones aplicadas, readiness `200`); README desde cero; health checks, lint y pruebas básicas en verde. Sin ese criterio completo, la Etapa 1 permanece **En curso / bloqueada por Neon**.
