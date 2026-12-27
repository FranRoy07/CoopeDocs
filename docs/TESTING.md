# Coope Docs — Pruebas

## Estado actual (2026-12-26)

- Backend (SQLite e2e): **suite completa en verde** (`pytest --ds=config.settings_e2e -q --tb=no`).
- Frontend: **lint + typecheck + tests + build en verde**.
- Colaboración: **tests en verde**.
- Playwright E2E: **2/2 en verde** (`frontend`, Chromium).

> Nota: la configuración E2E actual levanta backend con `backend/run_e2e.bat`, que **elimina y recrea** `backend/e2e.sqlite3`.

## Comandos

### Backend (`backend/`)
```powershell
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff format --check .
.\.venv\Scripts\python.exe manage.py check
.\.venv\Scripts\python.exe -m pytest --ds=config.settings_e2e -q
```

### Frontend (`frontend/`)
```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

### Colaboración (`collaboration/`)
```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

### E2E (`frontend/`)
```powershell
npx playwright test --reporter=list
```

## Cobertura E2E actual (básica)

- Carga de app + modo invitado local (crear/recargar documento local).
- Registro + workspace + documento + dos contextos + token colaboración + revocación.

## Pendiente de pruebas (siguiente etapa)

- Ampliar Playwright:
  - importación de documento local (register/login)
  - búsqueda avanzada (filtros/orden/paginación)
  - exportación MD/HTML
  - panel admin (staff/no staff)
  - papelera/restauración
- Validación en PostgreSQL/Neon real (migraciones recientes + smoke funcional).
- Smoke test en despliegue.

## Incidencias resueltas en esta sesión

- Fallo CI backend por `WorkspaceActivityView` (403 para usuario con permiso directo) corregido.
- `ActivityEvent.success` agregado como campo dedicado con migración.
