# Coope Docs — Estado del proyecto

## Última actualización

- **Fecha:** 2026-03-27
- **Estado general:** Fase 2 (seguridad y colaboración) ejecutada localmente y validada. Fase 1 ya estaba cerrada en commit previo.
- **Rama de trabajo local:** cambios de Fase 2 listos para commit/push (esta sesión).
- **Despliegue:** no realizado.

## Resumen ejecutivo

El proyecto avanzó más allá de la Etapa 8 documentada anteriormente. En sesiones previas se cerraron brechas pendientes y se implementaron etapas de UX/calidad/admin:

- **Etapa 11 (importación invitado):** importación real de documentos locales a cuenta (incluye estado Yjs) y flujo de importación en login/registro.
- **Etapa 12 (búsqueda avanzada):** filtros combinados, resaltado, orden, paginación/"Cargar más" e indexación/proyección para búsqueda.
- **Etapa 13 (exportación):** exportación **MD/HTML/TXT/JSON** y luego **PDF/DOCX** (cierre Etapa 19 parcial, formato simple texto/título).
- **Etapa 14 (accesibilidad):** foco visible, skip links, landmarks/ARIA, mensajes `aria-live`, confirmación en acciones destructivas, alto contraste y preferencia de movimiento reducido.
- **Etapa 15 (responsividad):** ajustes responsive en landing/dashboard/editor/paneles y CTA de instalación PWA (`beforeinstallprompt`).
- **Etapa 16 (admin panel):** módulo `adminpanel` (usuarios, logs con filtros+CSV, config, health) con acceso restringido a staff.
- **Etapa 17 (pulido UI):** paleta gris + verde apagado (sin neon), botones con estados/feedback, navegación "Volver" más consistente, correcciones de textos/tildes/mojibake.

## Fase 1 (mejoras-coope-docs.md) — cerrada

Fecha: 2026-03-27. Commit: `d4c1178 Fase 1 finalizada` (pushed a `origin/main`).

- **F1-B (protección de datos locales):** E2E usa DB separada `backend/e2e_test.sqlite3` (`config/settings_e2e.py` + `backend/run_e2e.bat`); no se borra `backend/e2e.sqlite3`.
- **F1-E (encoding):** corrección de mojibake en `README.md` y `docs/*.md` a UTF-8. Revisión de encoding de correos: `QuotedPrintableEmailMessage` (UTF-8/quoted-printable) y subject/body Unicode en invitaciones; sin cambio de código requerido.
- **F1-A (higiene git/CI):** `mejoras-coope-docs.md` fuera de git (`.gitignore`); sin `.env`, secretos ni DBs en staging. CI remoto verificado en verde (runs `52139626279` / `d4c1178`, `52139231625` / `f1a38a6`, `52015462700` / `69d46a2`; jobs backend/frontend/collaboration en success).
- **F1-C (Neon/migraciones):** migraciones aplicadas en Neon `production` (29 aplicadas, 0 users/docs), incluyendo `adminpanel.0001_initial` y `activity.0002_add_success_field`.
- **F1-D (rol coopedocs_collab):** rol creado/limitado en Neon `production` (NOSUPERUSER/NOCREATEDB/NOCREATEROLE/NOINHERIT) con grants mínimos. Verificación real: SELECT permitido en tablas de colaboración; **DENIED** en `accounts_user`, `django_session`, `adminpanel_systemconfig`, `workspaces_workspaceinvitation` y DELETE/INSERT en documentos.

Pendiente de Fase 1 (no bloquea Fase 2 local): definir/rotar password definitivo de `coopedocs_collab` y configurar servicio de colaboración con ese rol (sin commitear secretos).

## Fase 2 (mejoras-coope-docs.md) — ejecutada localmente

Fecha: 2026-03-27. Objetivo: seguridad y colaboración (sin arrancar Fase 3).

### Cambios implementados

- **Importación endurecida** (`backend/apps/documents/document_import.py`): requiere rol editor (`require_editor`), valida UUIDs/título/base64, aplica límite de tamaño de `yjs_state` (`IMPORT_MAX_YJS_STATE_CHARS`), valida match colección-espacio y usa `select_for_update()` + verificación de duplicado activo para evitar carrera.
- **Exportación HTML segura** (`backend/apps/documents/export.py`): respuesta como `attachment` con `X-Content-Type-Options: nosniff` y `Content-Security-Policy: sandbox; default-src 'none'; ...`; contenido escapado por `html.escape` (verificado por test).
- **CSV admin anti-fórmulas** (`backend/apps/adminpanel/views.py`): celdas que comienzan con `=`, `+`, `-`, `@`, tab o CR se prefijan con `'` (`_csv_safe`).
- **Actividad/papelera/búsqueda sin fuga cross-workspace** (`backend/apps/activity/views.py`): filtro de verbos sensibles (`SENSITIVE_VERBS`) para usuarios no owner/admin y `collection_names` limitado a colecciones del workspace solicitado. (La búsqueda y papelera ya estaban acotadas por membresía/colección; se añadieron pruebas de no fuga.)
- **Admin solo staff** (`backend/apps/adminpanel/views.py`): endpoints protegidos por `require_staff` (403 para usuario común), verificado por URL/API.
- **Rate limiting** (`settings.py`/`settings_e2e.py`/`settings_test.py` + vistas): `AuthRateThrottle` aplicado a registro, login e invitaciones (crear/revocar/responder) con tasas configurables por entorno de prueba.
- **Colaboración frontend offline/reconexión** (`frontend/src/features/collaboration/CloudEditor.tsx`): estado local al desconectar/offline para reflejar guardado en dispositivo y reconexión segura.
- **E2E/encoding UI** (`frontend/e2e/fase2.spec.ts`, `frontend/playwright.config.ts`, fixes de mojibake en vistas): Playwright levanta también el servidor de colaboración; pruebas Fase 2 cubren flujos críticos.

### Pruebas y resultados (evidencia real)

| Verificación | Resultado |
|---|---|
| Backend local (SQLite E2E) | `pytest --ds=config.settings_e2e -q --tb=short` → **117 passed** |
| Backend PostgreSQL real (Neon `etapa-7-test`, `--reuse-db`) | `pytest --ds=config.settings_test --reuse-db -q --tb=short` → **117 passed** (29 migraciones aplicadas) |
| Frontend typecheck | `npm run typecheck` → OK |
| Frontend lint | `npm run lint` → OK |
| Frontend tests (Vitest) | `npm run test` → **2 archivos / 9 tests passed** |
| Frontend build | `npm run build` → OK (warning de chunk grande preexistente) |
| Colaboración typecheck/lint/tests/build | `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` → OK (**5 tests passed**) |
| Playwright E2E completo | `npx playwright test --reporter=list` → **9/9 passed** |

### Escenarios Fase 2 (registrados)

| Escenario | Resultado | Evidencia |
|---|---|---|
| Importación: tamaño máximo, datos inválidos, duplicados | PASS | `backend/tests/test_stage20_security.py::test_import_rejects_invalid_size_types_and_cross_workspace_collection`, `test_import_requires_editor_role`; E2E `fase2.spec.ts` "importación..." (inválido/base64 sobredimensionado/duplicado/OK) |
| Búsqueda, actividad y papelera no muestran contenido ajeno | PASS | `test_search_activity_and_trash_do_not_leak_other_workspace_data` (API cross-workspace devuelve 404/vacío); E2E búsqueda y papelera con permisos |
| Exportación HTML no ejecuta scripts | PASS | `test_html_export_escapes_scripts_and_sets_hardening_headers` (`<script>` escapado, CSP sandbox, `nosniff`, attachment); E2E exportación HTML verifica ausencia de `<script>` y headers |
| CSV de logs no permite fórmulas | PASS | `test_admin_csv_export_neutralizes_formula_injection` (`'=2+2`, `'=1+1`) |
| Panel admin: usuario común no entra por URL ni por API | PASS | `test_admin_endpoints_deny_regular_users`, `test_admin_user_detail_denies_regular_users`; E2E "admin: usuario común no entra por UI ni por API; staff sí" |
| Límite de intentos en registro, ingreso e invitaciones | PASS | `test_rate_limits_on_register_and_login`, `test_rate_limits_on_invitations` (429) |
| Colaboración real con dos navegadores: edición, offline, reconexión, revocación y restauración | PASS (local, 2 contextos Playwright) | E2E `fase2.spec.ts` "colaboración real entre dos personas..." contra Django local + Hocuspocus local; verifica sync, estado offline/local, reconexión, snapshot+restore (epoch nuevo + UI "Restauración pendiente") y revocación (API 404 / sin acceso tras reload) |
| Colaboración real con dos navegadores y Neon (desplegado) | PENDIENTE / BLOQUEADO | No hay deploy ni servicio de colaboración configurado con `coopedocs_collab`; validación Neon usada para migraciones + suite backend en rama `etapa-7-test`, no para smoke desplegado |

### Notas de auditoría (Fase 2)

- La auditoría de seguridad se repitió sobre los puntos solicitados por la Fase 2 (importación, aislamiento de búsqueda/actividad/papelera, exportación HTML, CSV logs, admin, throttling). No se detectaron hallazgos graves abiertos en esos puntos tras los fixes y pruebas.
- El servicio de colaboración no consume `COLLAB_DATABASE_URL` en `collaboration/src/app.ts` (persistencia vía Django internal API); por eso la conexión de `coopedocs_collab` queda como trabajo de despliegue/configuración.

## Estado por áreas (realista)

| Área | Estado | Nota |
|---|---|---|
| Auth / Workspaces / Permisos | Implementado | Con pruebas backend en verde |
| Documentos / Colecciones / Editor | Implementado | Local + cloud (Yjs/Hocuspocus) |
| Invitado + importación a cuenta | Implementado / endurecido | Validación de payload/tamaño/rol/duplicado atómico |
| Búsqueda avanzada | Implementado | Filtros, highlight, orden, paginación; aislamiento cubierto por pruebas |
| Papelera / Actividad | Implementado | UI + API; visibilidad sensible acotada para no owner/admin |
| Exportación | Implementada | MD/HTML/TXT/JSON/PDF/DOCX; HTML con CSP sandbox/nosniff |
| Comentarios / Snapshots / Restore | Implementado | Incluye restore por endpoint público validado en E2E |
| Admin panel | Implementado (base) | Usuarios/logs/config/health, solo staff; CSV saneado |
| Accesibilidad / Responsividad / UI polish | Implementado (base) | Falta QA manual fina y auditoría externa |
| CI (GitHub Actions) | Ajustado localmente | Falta confirmar corrida remota tras push de Fase 2 |
| PostgreSQL/Neon real (cambios recientes) | Validado | Migraciones en `production`; suite backend 117 passed en rama `etapa-7-test` (`--reuse-db`) |
| Rol mínimo colaboración Neon | Creado/validado (parcial) | `coopedocs_collab` existe en `production`; password temporal/pendiente de rotación definitiva; no conectado a servicio desplegado |
| Deploy/demo | Pendiente | No realizado (Fase 3, no iniciada) |

## Pendientes principales (lo que falta)

1. **Confirmar CI remoto en verde** tras push de Fase 2.
2. **Rotar/definir password definitivo de `coopedocs_collab` en Neon** y configurar servicio de colaboración cuando exista despliegue (sin commitear secretos).
3. **Deploy + smoke test** (backend/frontend/collaboration) — Fase 3.
4. **Prueba real de colaboración con dos navegadores contra demo desplegada/Neon** (fuera de local) — Fase 3.
5. **Cierre documental final** cuando se complete deploy/validación real.

## Archivos relevantes de Fase 2 (resumen)

- Backend seguridad: `backend/apps/documents/document_import.py`, `backend/apps/documents/export.py`, `backend/apps/adminpanel/views.py`, `backend/apps/activity/views.py`, `backend/apps/workspaces/invitations.py`, `backend/config/settings.py`, `backend/config/settings_e2e.py`, `backend/config/settings_test.py`.
- Tests backend: `backend/tests/test_stage20_security.py`.
- Frontend/E2E: `frontend/e2e/fase2.spec.ts`, `frontend/playwright.config.ts`, `frontend/src/features/collaboration/CloudEditor.tsx`, correcciones de mojibake en vistas (`App.tsx`, `AdminPanel.tsx`, `DocumentTools.tsx`, `CollectionDesigner.tsx`, `GuestEditor.tsx`, `InvitationResponse.tsx`, `WorkspaceDashboard.tsx`).
- Docs: `docs/PROJECT_PROGRESS.md`, `docs/CHANGELOG.md`.

## Nota sobre documentación

- `ERS-CoopeDocs.md` sigue siendo la especificación funcional completa.
- Este archivo refleja el **estado real** conocido al 2026-03-27 (cierre local de Fase 2, pendiente push/CI remoto y Fase 3 no iniciada).
