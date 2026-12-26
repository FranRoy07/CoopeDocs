# Coope Docs

Plataforma web de documentos colaborativos (tipo Google Docs) con enfoque en colaboraci?n real, persistencia en base de datos y trabajo offline.

> **Estado actual (2026-12-26):** implementado localmente hasta **Etapa 17 (pulido UI/mobile)**, incluyendo ajustes de Etapas 11?14 (importaci?n, b?squeda avanzada, exportaci?n parcial, accesibilidad) y Etapa 16 (panel admin).  
> **Validado localmente en esta sesi?n:** backend `pytest --ds=config.settings_e2e -q` en verde, frontend `lint + test + build` en verde, colaboraci?n `test` en verde, Playwright E2E `2/2` en verde.  
> **Pendiente:** exportaci?n PDF/DOCX, validaci?n PostgreSQL/Neon real de cambios recientes, ampliar E2E, deploy/demo y commit/push de cambios locales.

## Fuente de verdad documental

- **Funcionalidades/requisitos completos (spec):** [`ERS-CoopeDocs.md`](ERS-CoopeDocs.md)
- **Estado real del proyecto:** [`docs/PROJECT_PROGRESS.md`](docs/PROJECT_PROGRESS.md)
- **Arquitectura t?cnica:** [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- **Pruebas:** [`docs/TESTING.md`](docs/TESTING.md)

## Qu? incluye hoy (implementado)

- **Cuentas y acceso:** registro, login, logout, sesi?n, CSRF.
- **Workspaces y permisos:** workspaces, membres?as, roles, invitaciones y control de acceso.
- **Documentos y colecciones:** CRUD, colecciones, metadatos, plantillas (incluye recetas/wiki seg?n implementaci?n actual).
- **Editor local/cloud:** editor TipTap + Yjs, persistencia local (IndexedDB), modo invitado.
- **Modo invitado + importaci?n:** documentos locales invitado e importaci?n a cuenta (flujo de registro/importaci?n).
- **Colaboraci?n:** JWT de colaboraci?n, sincronizaci?n realtime (Hocuspocus/Yjs), persistencia y restauraci?n de estado.
- **Comentarios e historial:** comentarios/hilos y snapshots/restauraci?n (Etapa 7).
- **B?squeda avanzada:** filtros, resaltado, orden, paginaci?n / cargar m?s.
- **Papelera y actividad:** borrado l?gico, restauraci?n, purga, registro de actividad.
- **Exportaci?n (parcial):** Markdown/HTML/TXT/JSON. **PDF/DOCX pendiente**.
- **Panel de administraci?n (staff):** gesti?n b?sica de usuarios, logs (con export CSV), config y health.
- **UI/UX:** mejoras de accesibilidad (foco visible, skip links, landmarks/ARIA, alto contraste), responsividad y pulido visual (paleta gris + verde apagado, botones con estados).

## Estructura del repositorio

```text
CoopeDocs/
??? backend/         # Django + DRF (API, auth, workspaces, documents, activity, adminpanel)
??? collaboration/   # Hocuspocus/Yjs (colaboraci?n realtime)
??? frontend/        # React + TypeScript + Vite + Tailwind
??? docs/            # Arquitectura, progreso, testing, decisiones, changelog
??? ERS-CoopeDocs.md # Especificaci?n de requisitos (fuente funcional)
??? README.md
```

## Requisitos

- **Node.js 24+** y npm
- **Python 3.12+**
- (Opcional para validaci?n real) **Neon PostgreSQL**
- Docker no es requerido para el flujo local actual

## Ejecuci?n local (Windows / PowerShell)

### Opci?n r?pida (local con SQLite, recomendada para desarrollo)

> Esta opci?n usa `config.settings_e2e` (SQLite). No borra datos por s? sola.

#### 1) Backend (terminal 1)
```powershell
cd backend
.\.venv\Scripts\python.exe manage.py migrate --settings=config.settings_e2e
.\.venv\Scripts\python.exe manage.py runserver 127.0.0.1:8000 --settings=config.settings_e2e
```

#### 2) Frontend (terminal 2)
```powershell
cd frontend
npm install
npm run dev
```

Abrir: `http://127.0.0.1:5173/`

#### 3) Colaboraci?n realtime (opcional, terminal 3)
```powershell
cd collaboration
npm install
$env:COLLAB_PORT="1234"
npm run dev
```

### Opci?n E2E/local limpia (resetea DB SQLite e2e)
```powershell
cd backend
.\run_e2e.bat
```
En otra terminal:
```powershell
cd frontend
npm run dev
```

> ?? `backend\run_e2e.bat` elimina y recrea `backend\e2e.sqlite3`.

## Comandos de verificaci?n

### Backend
```powershell
cd backend
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff format --check .
.\.venv\Scripts\python.exe manage.py check
.\.venv\Scripts\python.exe -m pytest --ds=config.settings_e2e -q
```

### Frontend
```powershell
cd frontend
npm run lint
npm run typecheck
npm test
npm run build
```

### Colaboraci?n
```powershell
cd collaboration
npm run lint
npm run typecheck
npm test
npm run build
```

### E2E (Playwright)
```powershell
cd frontend
npx playwright test --reporter=list
```
> El config de Playwright levanta backend con `backend/run_e2e.bat` y frontend con Vite (y reinicia la DB e2e).

## Notas y limitaciones actuales

- **PDF/DOCX**: pendiente (exportaci?n actual: MD/HTML/TXT/JSON).
- **Neon/PostgreSQL real**: pendiente validar migraciones/cambios recientes en entorno Neon real.
- **E2E**: cobertura b?sica (2 tests). Falta ampliar escenarios.
- **Deploy/demo**: pendiente.
- **Documentaci?n**: esta etapa actualiza la documentaci?n; seguir revisando coherencia al cerrar pendientes.

## Seguridad / operaci?n (resumen)

- CSRF y sesi?n por cookies en backend.
- Permisos por workspace/documento y control de acceso en endpoints.
- Actividad registra eventos (incluye campo `success`).
- No subir secretos (`.env` fuera de git).
