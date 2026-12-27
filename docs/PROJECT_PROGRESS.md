# Coope Docs ? Estado del proyecto

## ?ltima actualizaci?n

- **Fecha:** 2026-03-27
- **Estado general:** Implementado localmente hasta **Etapa 17** + cierre parcial Etapa 19 + **Fase 1 ejecutada** (estabilizaci?n/seguridad).
- **Rama de trabajo local:** cambios de Fase 1 listos para commit/push (ver secci?n Fase 1).
- **Despliegue:** no realizado.

## Resumen ejecutivo

El proyecto avanz? m?s all? de la Etapa 8 documentada anteriormente. En sesiones previas se cerraron brechas pendientes y se implementaron etapas de UX/calidad/admin:

- **Etapa 11 (importaci?n invitado):** importaci?n real de documentos locales a cuenta (incluye estado Yjs) y flujo de importaci?n en login/registro.
- **Etapa 12 (b?squeda avanzada):** filtros combinados, resaltado, orden, paginaci?n/"Cargar m?s" e indexaci?n/proyecci?n para b?squeda.
- **Etapa 13 (exportaci?n):** exportaci?n **MD/HTML/TXT/JSON** y luego **PDF/DOCX** (cierre Etapa 19 parcial, formato simple texto/t?tulo).
- **Etapa 14 (accesibilidad):** foco visible, skip links, landmarks/ARIA, mensajes `aria-live`, confirmaci?n en acciones destructivas, alto contraste y preferencia de movimiento reducido.
- **Etapa 15 (responsividad):** ajustes responsive en landing/dashboard/editor/paneles y CTA de instalaci?n PWA (`beforeinstallprompt`).
- **Etapa 16 (admin panel):** m?dulo `adminpanel` (usuarios, logs con filtros+CSV, config, health) con acceso restringido a staff.
- **Etapa 17 (pulido UI):** paleta gris + verde apagado (sin neon), botones con estados/feedback, navegaci?n "Volver" m?s consistente, correcciones de textos/tildes/mojibake.

Tambi?n se corrigi? un fallo persistente de CI:
- `tests/test_stage9.py::test_direct_permissions_activity_and_revocation` (403 en activity para usuario con permiso directo) ajustando `WorkspaceActivityView` para permitir acceso seguro sin filtrar eventos administrativos sensibles.

Y se agreg? mejora t?cnica pedida:
- `ActivityEvent.success` (campo dedicado) + migraci?n `activity.0002_add_success_field`.

## Validaci?n ejecutada (local)

### Backend
- `pytest --ds=config.settings_e2e -q --tb=no` ? suite completa en verde (104 passed) antes del commit de Fase 1.
- `pytest --ds=config.settings_e2e tests/test_stage16_admin.py -q` ? OK.
- `ruff check .` / `ruff format --check .` ? OK (validado en sesiones previas).

### Frontend
- `npm run lint` ? OK.
- `npx tsc --noEmit` ? OK.
- `npm test` ? OK.
- `npm run build` ? OK.

### Colaboraci?n
- `npm test` ? OK.

### E2E (Playwright)
- `npx playwright test --reporter=list` ? **2/2 passed** (validaci?n previa).
  - carga app + flujo invitado/local
  - registro/workspace/documento + dos contextos y revocaci?n
- Nota: `backend/run_e2e.bat` ahora usa `backend/e2e_test.sqlite3` (DB de pruebas separada) y ya **no borra** `backend/e2e.sqlite3`.

## Fase 1 (mejoras-coope-docs.md) ? ejecutada

Fecha: 2026-03-27.

- **F1-B (protecci?n de datos locales):** `backend/run_e2e.bat` y `backend/config/settings_e2e.py` cambiados para usar `backend/e2e_test.sqlite3` (DB E2E separada). Se agreg? `backend/e2e_test.sqlite3` a `.gitignore`. `backend/e2e.sqlite3` no se borra ni se commitea.
- **F1-E (encoding .md):** se corrigi? mojibake en `README.md` y `docs/*.md` (UTF-8). Se revis? encoding de emails: `backend/apps/workspaces/email.py` usa `charset utf-8` + quoted-printable y `invitations.py` env?a subject/body Unicode; no se detect? cambio de c?digo necesario.
- **F1-A (higiene git/CI):** `mejoras-coope-docs.md` se mantuvo fuera de git (`.gitignore`). No se incluyeron `.env`, secretos ni DBs en staging. Commit/push y verificaci?n CI remota: ver nota de cierre de fase en el chat/commit.
- **F1-C (Neon/migraciones):** conexi?n Django a Neon verificada (host Neon en `.env`, sin exponer secretos). `showmigrations` mostr? pendientes `adminpanel.0001_initial` y `activity.0002_add_success_field` (y otras migraciones base). Se ejecut? `migrate --noinput` contra Neon y aplic? correctamente todas las migraciones pendientes, incluyendo `adminpanel.0001_initial` y `activity.0002_add_success_field`. Suite backend local SQLite (`config.settings_e2e`) en verde; no se ejecut? pytest creando test DB en Neon.
- **F1-D (rol coopedocs_collab):** se cre?/limit? el rol `coopedocs_collab` en Neon (NOSUPERUSER/NOCREATEDB/NOCREATEROLE/NOINHERIT) con grants m?nimos (SELECT en tablas de documentos/workspaces/membres?as/permisos; INSERT/UPDATE en `documents_documentstate` y `documents_documentprojection`; UPDATE limitado en `documents_document`). Verificaci?n real con conexi?n como `coopedocs_collab`: acceso permitido a tablas de colaboraci?n y **DENIED (permission denied)** para `accounts_user`, `django_session`, `adminpanel_systemconfig`, `workspaces_workspaceinvitation` y DELETE en documentos. La contrase?a del rol fue rotada a un valor temporal durante la prueba y debe establecerse/rotarse por el administrador en Neon (no se guarda en repo).

## Estado por ?reas (realista)

| ?rea | Estado | Nota |
|---|---|---|
| Auth / Workspaces / Permisos | Implementado | Con pruebas backend previas y suite actual en verde |
| Documentos / Colecciones / Editor | Implementado | Local + cloud (Yjs/Hocuspocus) |
| Invitado + importaci?n a cuenta | Implementado | Incluye importaci?n de estado Yjs |
| B?squeda avanzada | Implementado | Filtros, highlight, orden, paginaci?n |
| Papelera / Actividad | Implementado | UI + API; fix de permisos en activity |
| Exportaci?n | Implementada | MD/HTML/TXT/JSON/PDF/DOCX (PDF/DOCX simples) |
| Comentarios / Snapshots / Restore | Implementado | Etapa 7 (validaci?n hist?rica local) |
| Admin panel | Implementado (base) | Usuarios/logs/config/health, solo staff |
| Accesibilidad / Responsividad / UI polish | Implementado (base) | Falta QA manual fina y auditor?a externa |
| CI (GitHub Actions) | Ajustado localmente | Workflow actualizado; falta confirmar corrida remota tras push de Fase 1 |
| PostgreSQL/Neon real (cambios recientes) | Validado parcialmente | Migraciones aplicadas en Neon (incl. adminpanel/activity.success). Falta suite dedicada contra Neon y smoke funcional completo |
| Rol m?nimo colaboraci?n Neon | Creado/validado | `coopedocs_collab` sin acceso a usuarios/sesiones; password debe rotarse/definirse por admin |
| Deploy/demo | Pendiente | No realizado |

## Pendientes principales (lo que falta)

1. **Definir/rotar password de `coopedocs_collab` en Neon** y configurar servicio de colaboraci?n con ese rol (sin commitear secretos).
2. **Validaci?n funcional/suite m?s amplia contra Neon** (si se decide) usando estrategia segura (sin crear/borrar DBs de prueba sin control).
3. **Ampliar cobertura E2E Playwright** (m?s flujos: b?squeda/export/import/papelera/admin UI).
4. **Verificar CI remoto en verde** tras push de Fase 1.
5. **Deploy + smoke test** (backend/frontend/collaboration).
6. **Cierre documental final** cuando se complete deploy/validaci?n real.

## Archivos relevantes de esta fase (resumen)

- Backend: `backend/config/settings_e2e.py`, `backend/run_e2e.bat`
- Docs: `README.md`, `docs/PROJECT_PROGRESS.md`, `docs/CHANGELOG.md`, `docs/ARCHITECTURE.md`, `docs/TESTING.md`, `docs/DECISIONS.md`, `docs/sql/coopedocs_collab_role.sql`
- Git/CI: `.gitignore`, `.github/workflows/ci.yml`

## Nota sobre documentaci?n

- `ERS-CoopeDocs.md` sigue siendo la especificaci?n funcional completa.
- Este archivo refleja el **estado real** conocido al 2026-03-27 (cierre Fase 1).
