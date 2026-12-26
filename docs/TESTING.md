# Coope Docs ? Pruebas

## Estado actual (2026-12-26)

- Backend (SQLite e2e): **suite completa en verde** (`pytest --ds=config.settings_e2e -q --tb=no`).
- Frontend: **lint + typecheck + tests + build en verde**.
- Colaboraci?n: **tests en verde**.
- Playwright E2E: **2/2 en verde** (`frontend`, Chromium).

> Nota: la configuraci?n E2E actual levanta backend con `backend/run_e2e.bat`, que **elimina y recrea** `backend/e2e.sqlite3`.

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

### Colaboraci?n (`collaboration/`)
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

## Cobertura E2E actual (b?sica)

- Carga de app + modo invitado local (crear/recargar documento local).
- Registro + workspace + documento + dos contextos + token colaboraci?n + revocaci?n.

## Pendiente de pruebas (siguiente etapa)

- Ampliar Playwright:
  - importaci?n de documento local (register/login)
  - b?squeda avanzada (filtros/orden/paginaci?n)
  - exportaci?n MD/HTML
  - panel admin (staff/no staff)
  - papelera/restauraci?n
- Validaci?n en PostgreSQL/Neon real (migraciones recientes + smoke funcional).
- Smoke test en despliegue.

## Incidencias resueltas en esta sesi?n

- Fallo CI backend por `WorkspaceActivityView` (403 para usuario con permiso directo) corregido.
- `ActivityEvent.success` agregado como campo dedicado con migraci?n.
