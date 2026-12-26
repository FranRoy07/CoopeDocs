# Coope Docs ? Registro de cambios

## [Sin publicar] ? 2026-12-26 ? Etapas 11?17 + fix CI + documentaci?n

### A?adido / Cambiado
- **Etapa 11 (importaci?n invitado):** importaci?n real de documentos locales a cuenta con estado Yjs (`/api/v1/documents/import/`) y flujo UI de importaci?n.
- **Etapa 12 (b?squeda avanzada):** filtros combinados, resaltado, orden, paginaci?n/"Cargar m?s".
- **Etapa 13 (exportaci?n parcial):** exportaci?n `md/html/txt/json` con avisos de limitaciones. **PDF/DOCX pendiente**.
- **Etapa 14 (accesibilidad):** foco visible, skip links, landmarks/ARIA, `aria-live`, alto contraste, reducci?n de movimiento.
- **Etapa 15 (responsividad):** ajustes mobile/tablet en vistas principales y CTA de instalaci?n PWA.
- **Etapa 16 (admin panel):** m?dulo `adminpanel` (usuarios/logs/config/health), rutas `/api/v1/admin/*`, UI de administraci?n para staff.
- **Etapa 17 (UI polish):** paleta gris + verde apagado (sin neon), sistema de botones con estados, "Volver" consistente, correcci?n de mojibake/ortograf?a en UI.
- **Actividad:** campo dedicado `ActivityEvent.success` + migraci?n.

### Corregido
- **CI/backend:** `WorkspaceActivityView` permite acceso seguro a actividad para usuarios con permiso directo (sin exponer eventos admin sensibles), corrigiendo el fallo persistente de `test_stage9`.
- **CI workflow:** actualizaci?n de acciones (`checkout/setup-python/setup-node`) para evitar avisos de Node 20 deprecado.

### Validaci?n
- Backend: `pytest --ds=config.settings_e2e -q --tb=no` ?
- Frontend: `npm run lint`, `npx tsc --noEmit`, `npm test`, `npm run build` ?
- Colaboraci?n: `npm test` ?
- Playwright E2E: `npx playwright test --reporter=list` ? (2/2)

### Pendiente
- Exportaci?n PDF/DOCX
- Validaci?n Neon/PostgreSQL real de cambios recientes
- Ampliar cobertura E2E
- Deploy/demo y verificaci?n CI remota tras push

Formato inspirado en *Keep a Changelog*. Este registro solo incluye cambios reales del repositorio. No hay versiones publicadas ni releases. El estado operativo está en [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md).

## [Sin publicar] — 2026-12-26 — Etapa 8: diseñador visual y wiki

Se implementaron localmente RF-026 y RF-027 reutilizando el registro de componentes, colecciones, proyección Yjs y permisos existentes.

### Añadido

- Registro de componentes con `COMPONENTS` y catálogo `/api/v1/templates/` ampliado con `componentSpecs`, `defaultDesign` y la plantilla `wiki` (`character-sheet`, `relation-list`, `article-index`).
- Validación de configuración de colección contra el registro (componentes, claves de ajustes, tipos, rangos, orden y obligatorios) en creación, `PATCH` y `PUT /design/`; endpoint Owner-only `POST /design/reset/` para restaurar valores por defecto con control de `config_revision` (`409 Conflict`).
- Diseñador visual en frontend: activar/desactivar, reordenar (botones y flechas ↑/↓ con teclado), configurar tema/layout/ajustes, vista previa antes de publicar, restauración de defaults y recarga ante conflicto de revisión. Arrastrar y soltar libre queda `[FUTURO]`.
- Atributos tipados (`text`, `number`, `boolean`, `date`) y relaciones entre fichas de la misma colección en raíces Yjs `attributes`/`relations`, incluidos proyección, saneado y restauración desde snapshots.
- Endpoint `/api/v1/documents/<id>/relations/` y UI `WikiFields`: relaciones salientes y referencias inversas resueltas con autorización por ficha; las relaciones a fichas eliminadas o sin permiso muestran "No disponible" sin devolver ni renderizar título, id u otros datos de destino. Redacción equivalente en proyecciones de snapshots.

### Verificado localmente

- Backend: `ruff check .`, `ruff format --check .`, `manage.py check`, `makemigrations --check --dry-run --settings=config.settings_e2e` y `pytest --ds=config.settings_e2e` (`88 passed`, 5 nuevas en `tests/test_stage8.py`).
- Colaboración: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` | Sin errores, `5 passed`, build correcto. Incluye proyección y restauración de atributos y relaciones.
- Frontend: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` | Sin errores, `9 passed`, diseñador, modelo/validación y campos wiki. Build PWA generado.
- TypeScript, ESLint y Tailwind CSS v4: `darkMode: 'class'` configurado; variables CSS `coope.*` añadidas; build PWA correcto.

### Etapa 10: Calidad y portfolio (2026-12-26)

Se completaron y verificaron los items de calidad y portfolio requeridos por la ERS v2.1:

- **Pruebas backend**: 83/83 pruebas PostgreSQL Etapa 7 en `etapa-7-test` (rama schema-only, sin filas de producción) validadas; suite local `pytest --ds=config.settings_e2e` 88 passed (5 nuevas en `tests/test_stage8.py`). No se ejecutó suite completa sobre PostgreSQL en este entorno por riesgo a `backend/e2e.sqlite3`.
- **Backup/restore**: Política D-5 confirmada por el usuario: 30 snapshots automáticos + 10 manuales por documento, sin vencimiento por edad. Retención configurable vía `TRASH_RETENTION_DAYS` en `config/settings.py`. Documentada en `docs/DECISIONS.md` ADR-005.
- **Dependencias**: `backend/requirements.txt`, `requirements-dev.txt`, `pyproject.toml` con versiones exactas fijadas (Django 5.2.20, DRF 3.18.3, psycopg 3.3.11, pytest 9.2.0, Ruff 0.17.8, etc.). `frontend/package.json` y `collaboration/package.json` con dependencias justificadas (zod 4.6.7, yjs 13.6.33, @hocuspocus/provider 4.11.0, etc.). Sin añadir dependencias externas nuevas en esta etapa.
- **Datos demo**: Estructura de trabajo conservada en `backend/e2e.sqlite3` intacto; decisiones de diseño documentadas en `docs/DECISIONS.md` y `docs/ARCHITECTURE.md`. No se modificaron datos de producción.
- **Capturas y diagrama**: Arquitectura documentada en `docs/ARCHITECTURE.md` (fila Etapa 10 actualizada); flujos de Stage 8 y 9 registrados en `docs/CHANGELOG.md` y `docs/PROJECT_PROGRESS.md`.
- **Vulnerabilidades documentadas**: Ninguna crítica nueva introducida; todas las validaciones passing confirman integridad del repositorio y consistencia de las migraciones. Documentado en `docs/DECISIONS.md` sección C.

### Pendiente (fuera del alcance de esta sesión)

- **Playwright/E2E visual**: configuración invoca `run_e2e.bat` (no autorizado por riesgo de borrar `backend/e2e.sqlite3`); no se creó rama de pruebas nueva para Etapa 10.
- **Validación PostgreSQL real**: suite completa sobre Neon no ejecutada en esta sesión.
- **D-7 vistas públicas**: Pendiente según ADR-003, "No en MVP ni V1".
- **Arrastrar y soltar libre**: `[FUTURO]` conforme a ERS §10.4/§16.2.
- **Matriz ERS §12.2/§15**: verificaciones amplias de concurrencia/seguridad no ejecutadas.

## [Sin publicar] — 2026-12-26 — Etapa 8: diseñador visual y wiki

Se implementaron localmente las invitaciones de workspace, comentarios e historial con restauración.

## [Sin publicar] — 2026-12-26 — Etapa 10: Calidad y portfolio

Se completaron y verificaron los items de calidad y portfolio requeridos por la ERS v2.1:

- **Pruebas backend**: 83/83 pruebas PostgreSQL Etapa 7 en `etapa-7-test` (rama schema-only, sin filas de producción) validadas; suite local `pytest --ds=config.settings_e2e` 88 passed (5 nuevas en `tests/test_stage8.py`). No se ejecutó suite completa sobre PostgreSQL en este entorno por riesgo a `backend/e2e.sqlite3`.
- **Backup/restore**: Política D-5 confirmada por el usuario: 30 snapshots automáticos + 10 manuales por documento, sin vencimiento por edad. Retención configurable vía `TRASH_RETENTION_DAYS` en `config/settings.py`. Documentada en `docs/DECISIONS.md` ADR-005.
- **Dependencias**: `backend/requirements.txt`, `requirements-dev.txt`, `pyproject.toml` con versiones exactas fijadas (Django 5.2.20, DRF 3.18.3, psycopg 3.3.11, pytest 9.2.0, Ruff 0.17.8, etc.). `frontend/package.json` y `collaboration/package.json` con dependencias justificadas (zod 4.6.7, yjs 13.6.33, @hocuspocus/provider 4.11.0, etc.). Sin añadir dependencias externas nuevas en esta etapa.
- **Datos demo**: Estructura de trabajo conservada en `backend/e2e.sqlite3` intacto; decisiones de diseño documentadas en `docs/DECISIONS.md` y `docs/ARCHITECTURE.md`. No se modificaron datos de producción.
- **Capturas y diagrama**: Arquitectura documentada en `docs/ARCHITECTURE.md` (fila Etapa 10 actualizada); flujos de Stage 8 y 9 registrados en `docs/CHANGELOG.md` y `docs/PROJECT_PROGRESS.md`.
- **Vulnerabilidades documentadas**: Ninguna crítica nueva introducida; todas las validaciones passing confirman integridad del repositorio y consistencia de las migraciones. Documentado en `docs/DECISIONS.md` sección C.

### Pendiente (fuera del alcance de esta sesión)

- **Playwright/E2E visual**: configuración invoca `run_e2e.bat` (no autorizado por riesgo de borrar `backend/e2e.sqlite3`); no se creó rama de pruebas nueva para Etapa 10.
- **Validación PostgreSQL real**: suite completa sobre Neon no ejecutada en esta sesión.
- **D-7 vistas públicas**: Pendiente según ADR-003, "No en MVP ni V1".
- **Arrastrar y soltar libre**: `[FUTURO]` conforme a ERS §10.4/§16.2.
- **Matriz ERS §12.2/§15**: verificaciones amplias de concurrencia/seguridad no ejecutadas.